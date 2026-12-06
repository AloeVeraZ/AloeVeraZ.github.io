import * as T from 'three';

// The scene's tints follow the look the CAD page was opened under (cad/index.html).
const looks = {
    purple: {grid:[0xaa92c6,0x927eaa], rim:0xd8c6ff, ground:0x6a606e},
    space: {grid:[0x8eaed4,0x7690b2], rim:0xc4d8f4, ground:0x5c6470},
    plain: {grid:[0xa3a3a3,0x8a8a8a], rim:0xf2f2f2, ground:0x646464}
};
export const look = looks[globalThis.document?.documentElement.dataset.look] || looks.purple;

// A finite patch in world coordinates. Its lines follow the ground plane
// under orbit and fade out before they can form a wall behind the assembly.
export function floorGrid(cell, radius) {
    const divisions=2*Math.ceil(radius/cell);
    const grid=new T.GridHelper(divisions*cell,divisions,...look.grid);
    grid.material.onBeforeCompile=shader=>{
        shader.uniforms.patchRadius={value:radius};
        shader.vertexShader='varying vec2 floorPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nfloorPoint = position.xz;');
        shader.fragmentShader='uniform float patchRadius; varying vec2 floorPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',
            '#include <color_fragment>\ndiffuseColor.a *= 1.0-smoothstep(0.40, 1.0, length(floorPoint)/patchRadius);');
    };
    grid.material.transparent=true; grid.material.opacity=.29; grid.material.depthWrite=false;
    grid.visible=false;
    return grid;
}
