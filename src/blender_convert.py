import sys

import bpy
from mathutils import Vector


def export_browser_model(destination):
    if not any(obj.type == 'MESH' for obj in bpy.context.scene.objects):
        raise ValueError('The scene has no mesh objects')
    bpy.ops.export_scene.gltf(filepath=destination, export_format='GLB', export_cameras=False,
                              export_lights=False, export_animations=False)


def blender_scene(source, destination):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=source)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    if not meshes:
        raise ValueError('The model has no mesh objects')
    points = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    low = Vector(tuple(min(point[axis] for point in points) for axis in range(3)))
    high = Vector(tuple(max(point[axis] for point in points) for axis in range(3)))
    center = (low + high) / 2
    span = max((high - low).length, 0.01)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_distance = span * 2.5
                area.spaces.active.region_3d.view_location = center
                area.spaces.active.clip_start = max(0.0001, span / 2000)
                area.spaces.active.shading.type = 'MATERIAL'
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=destination)


operation, source, destination = sys.argv[sys.argv.index('--') + 1:]
if operation == 'export-glb':
    export_browser_model(destination)
else:
    blender_scene(source, destination)
