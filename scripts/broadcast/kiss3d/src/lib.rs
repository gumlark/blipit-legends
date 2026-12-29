use kiss3d::prelude::*;
use wasm_bindgen::prelude::*;

mod contact;
mod live;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = globalThis, js_name = kissFailure)]
    fn failed(message: &str);
    #[wasm_bindgen(js_namespace = globalThis, js_name = kissCapture)]
    fn capture_frame();
}

#[wasm_bindgen]
pub struct Pilot {
    window: Window,
    size: (u32, u32),
    scene: SceneNode3d,
    actors: SceneNode3d,
    levels: Vec<SceneNode3d>,
    joints: Vec<SceneNode3d>,
    props: Vec<SceneNode3d>,
    lights: Vec<SceneNode3d>,
    patches: SceneNode3d,
    skins: usize,
}

fn vector(data: &[f32]) -> Vec3 {
    Vec3::new(data[0], data[1], data[2])
}

fn rgb(data: &[f32]) -> Color {
    Color::new(data[0], data[1], data[2], 1.0)
}

// World translation, quaternion (xyzw), scale. Actor joint nodes are siblings.
fn place(node: &mut SceneNode3d, data: &[f32]) {
    node.set_position(vector(data));
    node.set_rotation(Quat::from_xyzw(data[3], data[4], data[5], data[6]).normalize());
    node.set_local_scale(data[7], data[8], data[9]);
}

#[wasm_bindgen]
pub async fn open(
    people: Vec<u8>,
    field: Vec<u8>,
    fade: Vec<u8>,
    dpr: f64,
    height: u32,
) -> Result<Pilot, JsValue> {
    console_error_panic_hook::set_once();
    if !matches!(height, 720 | 1080 | 1440 | 2160) {
        return Err("Unsupported surface size".into());
    }
    let width = height / 9 * 16;
    let attrs = winit::window::Window::default_attributes()
        .with_title("First base")
        .with_inner_size(winit::dpi::LogicalSize::new(
            width as f64 / dpr,
            height as f64 / dpr,
        ));
    let mut window = Window::new_with_window_attributes(attrs).await;
    let context = Context::get();
    context
        .device
        .set_device_lost_callback(|reason, message| failed(&format!("Lost {reason:?} {message}")));
    context
        .device
        .on_uncaptured_error(std::sync::Arc::new(|error: wgpu::Error| {
            failed(&format!("WebGPU error {error}"));
        }));
    if context.adapter.get_info().backend != wgpu::Backend::BrowserWebGpu {
        return Err("Expected browser WebGPU".into());
    }
    window.set_shadow_atlas_layers(1);
    window.set_shadow_resolution(2048);
    window.set_shadows_enabled(true);
    let mut scene = SceneNode3d::empty();
    let mut actors = scene.add_gltf_from_memory(&people, Vec3::ONE).root;
    actors.enable_backface_culling_recursive(false);
    let mut skins = 0;
    let mut unskinned = 0;
    actors.apply_to_objects_recursive(&mut |object| {
        if object.has_skin() {
            skins += 1;
        } else {
            unskinned += 1;
        }
    });
    if skins == 0 || unskinned != 0 {
        return Err("Expected skinning on every player primitive".into());
    }
    let mut joints = Vec::new();
    let mut levels = Vec::new();
    let roots = actors.data().children().to_vec();
    if roots.len() != 8 {
        return Err("Expected two rigs with three levels each".into());
    }
    for actor in roots.chunks_exact(4) {
        joints.extend_from_slice(actor[0].data().children());
        levels.extend_from_slice(&actor[1..]);
    }
    let park = scene.add_gltf_from_memory(&field, Vec3::ONE).root;
    let mut props = park.data().children().to_vec();
    if props.len() != 9 {
        return Err("Unexpected field layout".into());
    }
    for i in [0, 1, 6, 7] {
        let node = &mut props[i];
        node.apply_to_objects_mut_recursive(&mut |o| o.set_casts_shadows(false));
    }
    let lights = (0..3)
        .map(|_| scene.add_light(Light::directional(Vec3::NEG_Y)))
        .collect();
    let patches = contact::create(&mut scene, &fade);
    Ok(Pilot {
        size: (width, height),
        window,
        scene,
        actors,
        levels,
        joints,
        props,
        lights,
        patches,
        skins,
    })
}

#[wasm_bindgen]
impl Pilot {
    pub fn adapter(&self) -> String {
        format!("{:?}", Context::get().adapter.get_info())
    }

    pub fn fallback(&self) -> bool {
        Context::get().adapter.get_info().device_type == wgpu::DeviceType::Cpu
    }

    // Read back the actual flat joint nodes for stills. This is independent of the
    // JS buffer after transfer. The private shader palette is not exposed by Kiss3d.
    pub fn joint_matrices(&self) -> Vec<f32> {
        self.joints
            .iter()
            .flat_map(|joint| {
                kiss3d::glamx::Mat4::from_scale_rotation_translation(
                    joint.local_scale(),
                    joint.rotation(),
                    joint.position(),
                )
                .to_cols_array()
            })
            .collect()
    }

    pub fn buffer_size(&self) -> Vec<u32> {
        let size = self.window.size();
        vec![size.x, size.y]
    }

    pub fn skins(&self) -> usize {
        self.skins
    }

    pub fn lighting(&mut self, data: &[f32]) {
        self.window.set_background_color(rgb(data));
        self.window.set_ambient(data[3]);
        self.window.set_ambient_color(rgb(&data[4..]));
        self.window
            .set_fog(Fog::exponential_squared(rgb(&data[7..]), data[10]));
        self.window.set_shadow_softness(data[11]);
        for (i, (node, args)) in self
            .lights
            .iter_mut()
            .zip(data[12..].chunks_exact(7))
            .enumerate()
        {
            node.modify_light(|light| {
                *light = Light::directional(-vector(args).normalize())
                    .with_color(rgb(&args[3..]))
                    .with_intensity(args[6])
                    .with_enabled(args[6] > 0.0)
                    .with_casts_shadows(i == 0);
            });
        }
    }

    pub async fn draw(
        &mut self,
        data: Vec<f32>,
        joints: Vec<f32>,
        contacts: Vec<f32>,
        capture: bool,
    ) -> Result<(), JsValue> {
        if data.len() != 42 || joints.len() != 10 * self.joints.len() {
            return Err("Frame or joint layout mismatch".into());
        }
        let mut camera = OrbitCamera3d::new_with_frustum(
            27_f32.to_radians(),
            0.05,
            200.0,
            vector(&data),
            vector(&data[3..]),
        );
        let bounce = data[6] > 0.0;
        self.actors.set_visible(!bounce);
        for (i, level) in self.levels.iter_mut().enumerate() {
            level.set_visible(data[40 + i / 3] == (i % 3) as f32);
        }
        let field = data[39] > 0.;
        self.props[2].set_visible(!field);
        for node in &mut self.props[6..] {
            node.set_visible(field);
        }
        if !bounce {
            for (node, trs) in self.joints.iter_mut().zip(joints.chunks_exact(10)) {
                place(node, trs);
            }
        }
        // Rigid props are ordered turf, clay, bag, ball, shade card, bat.
        place(&mut self.props[3], &data[9..]);
        let glow = data[7];
        self.props[3].set_emissive_recursive(Color::new(glow, glow, glow, 1.0));
        self.props[4].set_visible(bounce);
        if bounce {
            place(&mut self.props[4], &data[19..]);
        }
        self.props[5].set_visible(data[8] > 0.0);
        if data[8] > 0.0 {
            place(&mut self.props[5], &data[29..]);
        }
        contact::update(&mut self.patches, &contacts);
        // The Wasm rasterizer presents synchronously before yielding to rAF.
        let rendered = {
            let mut render = std::pin::pin!(self.window.render_3d(&mut self.scene, &mut camera));
            let mut pending = capture;
            std::future::poll_fn(|cx| {
                let result = render.as_mut().poll(cx);
                if pending {
                    capture_frame();
                    pending = false;
                }
                result
            })
            .await
        };
        if !rendered {
            return Err("Window closed".into());
        }
        if camera.eye().distance(vector(&data)) > 0.0001
            || camera.at().distance(vector(&data[3..])) > 0.0001
        {
            return Err("Camera changed during rendering".into());
        }
        if !self.window.shadows_enabled() || self.window.shadow_resolution() != 2048 {
            return Err("Unexpected shadow configuration".into());
        }
        let size = self.window.size();
        if (size.x, size.y) != self.size {
            return Err(format!("Unexpected surface {size:?}").into());
        }
        Ok(())
    }
}
