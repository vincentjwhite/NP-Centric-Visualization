// src/components/ProjectedCompoundMarker.js
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";

const vertexShader = `
    void main() {
        vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewPosition;
        gl_PointSize = 14.0;
    }
`;

const fragmentShader = `
    void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        float distSq = dot(centered, centered);
        if (distSq > 0.25) {
            discard;
        }
        // Bright hot pink (#ff1493) with a crisp white rim so it pops from the global view
        vec3 color = (distSq > 0.17) ? vec3(1.0, 1.0, 1.0) : vec3(1.0, 0.08, 0.58);
        gl_FragColor = vec4(color, 1.0);
    }
`;

export default function ProjectedCompoundMarker({ coord }) {
    const geometry = useMemo(() => {
        const geo = new THREE.BufferGeometry();
        if (!coord) return geo;
        const pos = new Float32Array([
            Number(coord.x) || 0,
            Number(coord.y) || 0,
            Number(coord.z) || 0
        ]);
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        return geo;
    }, [coord]);

    const material = useMemo(() => {
        return new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            fog: false
        });
    }, []);

    useEffect(() => {
        return () => {
            geometry.dispose();
            material.dispose();
        };
    }, [geometry, material]);

    if (!coord) return null;

    return (
        <points
            renderOrder={1000}
            geometry={geometry}
            material={material}
            raycast={() => null}
        />
    );
}