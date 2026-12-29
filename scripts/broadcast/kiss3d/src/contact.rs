use kiss3d::prelude::*;

// Same maximum as webgpu/shadows.ts. Pad unused triangles with coincident vertices.
const CAPACITY: usize = 24 * 8 * 3;

pub fn create(scene: &mut SceneNode3d, fade: &[u8]) -> SceneNode3d {
    let faces = (0..CAPACITY as u32)
        .step_by(3)
        .map(|i| [i, i + 1, i + 2])
        .collect();
    let mesh = GpuMesh3d::new(
        vec![Vec3::ZERO; CAPACITY],
        faces,
        Some(vec![Vec3::Y; CAPACITY]),
        Some(vec![Vec2::ZERO; CAPACITY]),
        true,
    );
    let mut node = scene.add_mesh(Rc::new(RefCell::new(mesh)), Vec3::ONE);
    node.set_texture_from_memory(fade, "contact");
    node.enable_backface_culling(false);
    node.set_casts_shadows(false);
    node.set_alpha_mode(AlphaMode::Blend);
    node.set_color(Color::new(0., 0., 0., 0.42));
    node
}

pub fn update(node: &mut SceneNode3d, data: &[f32]) {
    node.set_visible(!data.is_empty());
    if data.is_empty() {
        return;
    }
    assert!(data.len() <= CAPACITY * 5 && data.len() % 15 == 0);
    node.modify_vertices(&mut |v| {
        v.fill(Vec3::ZERO);
        for (vertex, item) in v.iter_mut().zip(data.chunks_exact(5)) {
            *vertex = super::vector(item);
        }
    });
    node.modify_uvs(&mut |uv| {
        for (coord, item) in uv.iter_mut().zip(data.chunks_exact(5)) {
            *coord = Vec2::new(item[3], item[4]);
        }
    });
}
