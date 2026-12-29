//! Live TV. A custom Kiss3d pass keeps game geometry resident across director cuts.
use bytemuck::cast_slice;
use kiss3d::prelude::*;
use std::collections::HashMap;
use wasm_bindgen::prelude::*;
use wgpu::BufferUsages as Usage;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace=globalThis,js_name=kissSubmitted)]
    fn submitted_frame();
}

struct Geometry {
    vertices: wgpu::Buffer,
    indices: wgpu::Buffer,
    count: u32,
}

struct Broadcast {
    pipeline: wgpu::RenderPipeline,
    resources: wgpu::BindGroup,
    depth: wgpu::TextureView,
    shadow_pipeline: wgpu::RenderPipeline,
    shadow_inputs: wgpu::BindGroup,
    shadows: wgpu::BindGroup,
    sampler: wgpu::Sampler,
    camera: wgpu::Buffer,
    items: wgpu::Buffer,
    bones: wgpu::Buffer,
    meshes: HashMap<u32, Geometry>,
    photos: HashMap<u32, wgpu::BindGroup>,
    commands: Vec<u32>,
    submitted: Rc<std::cell::Cell<bool>>,
}

impl Broadcast {
    fn cast_shadows(&self, ctx: &Context, items: &[f32]) {
        let mut encoder = ctx.create_command_encoder(Some("TV key light"));
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("TV key light"),
                color_attachments: &[],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.depth,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            pass.set_pipeline(&self.shadow_pipeline);
            pass.set_bind_group(0, &self.shadow_inputs, &[]);
            for group in self.commands.chunks_exact(6) {
                if items[32 * group[3] as usize + 30] == 0.0 {
                    continue;
                }
                let mesh = &self.meshes[&group[0]];
                pass.set_vertex_buffer(0, mesh.vertices.slice(..));
                pass.set_index_buffer(mesh.indices.slice(..), wgpu::IndexFormat::Uint32);
                pass.draw_indexed(
                    group[1]..group[1] + group[2],
                    0,
                    group[3]..group[3] + group[4],
                );
            }
        }
        ctx.submit([encoder.finish()]);
    }
}

impl Renderer3d for Broadcast {
    fn render(
        &mut self,
        _: usize,
        _: &mut dyn Camera3d,
        pass: &mut wgpu::RenderPass<'_>,
        _: &RenderContext,
    ) {
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &self.resources, &[]);
        pass.set_bind_group(2, &self.shadows, &[]);
        for group in self.commands.chunks_exact(6) {
            let mesh = &self.meshes[&group[0]];
            pass.set_bind_group(1, &self.photos[&group[5]], &[]);
            pass.set_vertex_buffer(0, mesh.vertices.slice(..));
            pass.set_index_buffer(mesh.indices.slice(..), wgpu::IndexFormat::Uint32);
            pass.draw_indexed(
                group[1]..group[1] + group[2],
                0,
                group[3]..group[3] + group[4],
            );
        }
        self.submitted.set(true);
    }
}

#[wasm_bindgen]
pub struct Live {
    window: Window,
    scene: SceneNode3d,
    pass: Broadcast,
}

#[wasm_bindgen]
pub async fn live(width: u32, height: u32, dpr: f64) -> Result<Live, JsValue> {
    console_error_panic_hook::set_once();
    let attrs = winit::window::Window::default_attributes().with_inner_size(
        winit::dpi::LogicalSize::new(width as f64 / dpr, height as f64 / dpr),
    );
    let mut window = Window::new_with_window_attributes(attrs).await;
    window.set_samples(NumSamples::One);
    let ctx = Context::get();
    let info = ctx.adapter.get_info();
    if info.backend != wgpu::Backend::BrowserWebGpu {
        return Err("No browser WebGPU".into());
    }
    ctx.device
        .set_device_lost_callback(|_, msg| super::failed(&msg));
    ctx.device
        .on_uncaptured_error(std::sync::Arc::new(|e: wgpu::Error| {
            super::failed(&e.to_string())
        }));
    let shader = ctx.create_shader_module(Some("Live broadcast"), include_str!("live.wgsl"));
    let attrs = wgpu::vertex_attr_array![
        0 => Float32x4, 1 => Float32x4, 2 => Float32x4, 3 => Float32x4, 4 => Float32x4, 5 => Float32x2
    ];
    let targets = [Some(wgpu::ColorTargetState {
        format: Context::render_format(),
        blend: Some(wgpu::BlendState::ALPHA_BLENDING),
        write_mask: wgpu::ColorWrites::ALL,
    })];
    let build = |shadow: bool| {
        ctx.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("Live broadcast"),
            layout: None,
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some(if shadow { "caster" } else { "vertex" }),
                compilation_options: Default::default(),
                buffers: &[wgpu::VertexBufferLayout {
                    array_stride: 88,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &attrs,
                }],
            },
            fragment: if shadow {
                None
            } else {
                Some(wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some("fragment"),
                    compilation_options: Default::default(),
                    targets: &targets,
                })
            },
            primitive: Default::default(),
            depth_stencil: Some(wgpu::DepthStencilState {
                format: Context::depth_format(),
                depth_write_enabled: Some(true),
                depth_compare: Some(wgpu::CompareFunction::LessEqual),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        })
    };
    let pipeline = build(false);
    let shadow_pipeline = build(true);
    let camera = ctx.create_buffer_simple(None, 84 * 4, Usage::UNIFORM | Usage::COPY_DST);
    let items = ctx.create_buffer_simple(None, 128 * 196608, Usage::STORAGE | Usage::COPY_DST);
    let bones = ctx.create_buffer_simple(None, 64 * 65536, Usage::STORAGE | Usage::COPY_DST);
    let bind = |pipeline: &wgpu::RenderPipeline| {
        ctx.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: camera.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: items.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: bones.as_entire_binding(),
                },
            ],
        })
    };
    let resources = bind(&pipeline);
    let shadow_inputs = bind(&shadow_pipeline);
    let depth = ctx
        .create_texture(&wgpu::TextureDescriptor {
            label: Some("TV shadows"),
            size: wgpu::Extent3d {
                width: 2048,
                height: 2048,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: Context::depth_format(),
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        })
        .create_view(&Default::default());
    let compare = ctx.create_sampler(&wgpu::SamplerDescriptor {
        compare: Some(wgpu::CompareFunction::LessEqual),
        min_filter: wgpu::FilterMode::Linear,
        mag_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let shadows = ctx.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(2),
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(&depth),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: wgpu::BindingResource::Sampler(&compare),
            },
        ],
    });
    let sampler = ctx.create_sampler(&wgpu::SamplerDescriptor {
        address_mode_u: wgpu::AddressMode::Repeat,
        address_mode_v: wgpu::AddressMode::Repeat,
        min_filter: wgpu::FilterMode::Linear,
        mag_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let pass = Broadcast {
        shadows,
        depth,
        shadow_pipeline,
        shadow_inputs,
        pipeline,
        resources,
        sampler,
        camera,
        items,
        bones,
        meshes: HashMap::new(),
        photos: HashMap::new(),
        commands: Vec::new(),
        submitted: Rc::new(std::cell::Cell::new(false)),
    };
    let mut tv = Live {
        window,
        scene: SceneNode3d::empty(),
        pass,
    };
    tv.photo(0, 1, 1, &[255; 4])?;
    Ok(tv)
}

#[wasm_bindgen]
impl Live {
    pub fn resize(&mut self, width: u32, height: u32) {
        self.window.canvas_mut().resize(width, height);
    }
    pub fn buffer_size(&self) -> Vec<u32> {
        let size = self.window.size();
        vec![size.x, size.y]
    }
    pub fn adapter(&self) -> String {
        format!("{:?}", Context::get().adapter.get_info())
    }

    pub fn remove(&mut self, id: u32, photo: bool) {
        if photo {
            self.pass.photos.remove(&id);
        } else {
            self.pass.meshes.remove(&id);
        }
    }

    pub fn mesh(&mut self, id: u32, v: &[f32], indices: &[u32]) -> Result<(), JsValue> {
        if v.len() % 22 != 0 || indices.iter().any(|&i| i as usize >= v.len() / 22) {
            return Err("Invalid geometry".into());
        }
        let ctx = Context::get();
        let mesh = Geometry {
            vertices: ctx.create_buffer_init(None, cast_slice(v), Usage::VERTEX | Usage::COPY_DST),
            indices: ctx.create_buffer_init(None, cast_slice(indices), Usage::INDEX),
            count: indices.len() as u32,
        };
        self.pass.meshes.insert(id, mesh);
        Ok(())
    }

    pub fn update(&mut self, id: u32, v: &[f32]) -> Result<(), JsValue> {
        let mesh = self.pass.meshes.get(&id).ok_or("Missing dynamic mesh")?;
        if mesh.vertices.size() != v.len() as u64 * 4 {
            return Err("Vertex count changed".into());
        }
        Context::get().write_buffer(&mesh.vertices, 0, cast_slice(v));
        Ok(())
    }

    pub fn photo(
        &mut self,
        id: u32,
        width: u32,
        height: u32,
        pixels: &[u8],
    ) -> Result<(), JsValue> {
        if width == 0
            || height == 0
            || width > 4096
            || height > 4096
            || pixels.len() != width as usize * height as usize * 4
        {
            return Err("Invalid texture".into());
        }
        let ctx = Context::get();
        let size = wgpu::Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        };
        let texture = ctx.create_texture(&wgpu::TextureDescriptor {
            label: None,
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8UnormSrgb,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        ctx.write_texture(
            texture.as_image_copy(),
            pixels,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(width * 4),
                rows_per_image: Some(height),
            },
            size,
        );
        let view = texture.create_view(&Default::default());
        let group = ctx.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &self.pass.pipeline.get_bind_group_layout(1),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(&view),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&self.pass.sampler),
                },
            ],
        });
        self.pass.photos.insert(id, group);
        Ok(())
    }

    pub async fn draw(
        &mut self,
        camera: Vec<f32>,
        items: Vec<f32>,
        bones: Vec<f32>,
        commands: Vec<u32>,
    ) -> Result<(), JsValue> {
        let pass = &mut self.pass;
        if camera.len() != 84
            || items.len() % 32 != 0
            || items.len() > 32 * 196608
            || bones.len() % 16 != 0
            || bones.len() > 16 * 65536
            || commands.is_empty()
            || commands.len() % 6 != 0
        {
            return Err("Invalid live frame".into());
        }
        for g in commands.chunks_exact(6) {
            let mesh = pass.meshes.get(&g[0]).ok_or("Missing mesh")?;
            if g[1].saturating_add(g[2]) > mesh.count
                || g[3].saturating_add(g[4]) as usize > items.len() / 32
                || !pass.photos.contains_key(&g[5])
            {
                return Err("Invalid live draw".into());
            }
        }
        let ctx = Context::get();
        ctx.write_buffer(&pass.camera, 0, cast_slice(&camera));
        ctx.write_buffer(&pass.items, 0, cast_slice(&items));
        if !bones.is_empty() {
            ctx.write_buffer(&pass.bones, 0, cast_slice(&bones));
        }
        self.window.set_background_color(super::rgb(&camera[20..]));
        pass.commands = commands;
        if camera[72] > 0. {
            pass.cast_shadows(&ctx, &items);
        }
        // Kiss3d 0.47 calls Context::submit after the custom pass and before its first
        // rAF wait. This timestamps submission only. Compositor display is unobserved.
        let submitted = pass.submitted.clone();
        submitted.set(false);
        let mut announced = false;
        let mut render = std::pin::pin!(self.window.render(
            Some(&mut self.scene),
            None,
            None,
            None,
            Some(pass),
            None
        ));
        let ok = std::future::poll_fn(|cx| {
            let outcome = render.as_mut().poll(cx);
            if !announced && submitted.get() {
                announced = true;
                submitted_frame();
            }
            outcome
        })
        .await;
        if !ok || !announced {
            return Err("Kiss3d did not submit the TV frame".into());
        }
        Ok(())
    }
}
