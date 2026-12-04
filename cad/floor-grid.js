import * as T from 'three';

// A finite patch in world coordinates. Its lines follow the ground plane
// under orbit and fade out before they can form a wall behind the assembly.
export function floorGrid(cell, radius) {
    const divisions=2*Math.ceil(radius/cell);
    const grid=new T.GridHelper(divisions*cell,divisions,0xaa92c6,0x927eaa);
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
