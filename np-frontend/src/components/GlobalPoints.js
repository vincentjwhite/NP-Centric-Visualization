// src/components/GlobalPoints.js
 
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { getAllCentroids } from "../api/api";
 
const vertexShader = `
    uniform float pointSize;
    attribute float density; 
    varying float vDensity;  
    void main() {
        vDensity = density;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = pointSize;
    }
`;
 
const fragmentShader = `
    uniform float opacity;
    uniform float uDensityMultiplier;
    uniform float uDimFactor; // Multiplier to physically darken RGB
    varying float vDensity;
 
    void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        if (dot(centered, centered) > 0.25) discard;
        float d = clamp(vDensity * uDensityMultiplier, 0.0, 1.0);
        vec3 color;
        vec3 pureBlue = vec3(0.0, 0.25, 1.0);
        vec3 pureYellow = vec3(0.9, 0.9, 0.9);
        vec3 pureRed = vec3(1.0, 0.0, 0.0);
        if (d < 0.65) {
            color = mix(pureBlue, pureYellow, d * 2.0);
        } else {
            color = mix(pureYellow, pureRed, (d - 0.5) * 2.0);
        }
        // True dimming: scale the RGB values down so dense stacking cannot produce bright pixels
        gl_FragColor = vec4(color * uDimFactor, opacity);
    }
`;
 
export default function GlobalPoints({ isFocused = false, searchActive = false }) {
    const materialRef = useRef();
    const [centroidsData, setCentroidsData] = useState(null);
 
    useEffect(() => {
        let isCancelled = false;
        async function fetchCentroids() {
            try {
                const data = await getAllCentroids();
                if (!isCancelled && data) {
                    const positions = new Float32Array(data.length * 3);
                    const densities = new Float32Array(data.length);
 
                    for (let i = 0; i < data.length; i++) {
                        positions.set(data[i].centroid, i * 3);
                        densities[i] = data[i].density || 0.0; 
                    }
                    setCentroidsData({ positions, densities });
                }
            } catch (err) {
                console.error("Failed to load Tier 4 centroids:", err);
            }
        }
        fetchCentroids();
        return () => { isCancelled = true; };
    }, []);
 
    const geometry = useMemo(() => {
        if (!centroidsData) return null;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(centroidsData.positions, 3));
        geo.setAttribute("density", new THREE.BufferAttribute(centroidsData.densities, 1));
        geo.computeBoundingSphere();
        return geo;
    }, [centroidsData]);
 
    const material = useMemo(() => {
        return new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
            uniforms: {
                opacity: { value: 0.8 },
                pointSize: { value: 4.0 },
                uDensityMultiplier: { value: 0.9 },
                uDimFactor: { value: 1.0 }
            }
        });
    }, []);
 
    useEffect(() => {
        if (material) {
            if (isFocused || searchActive) {
                material.uniforms.opacity.value = 1.0;
                if (material.uniforms.uDimFactor) {
                    material.uniforms.uDimFactor.value = 0.35;
                }
                material.visible = false;
            } else {
                material.uniforms.opacity.value = 1.0;
                if (material.uniforms.uDimFactor) {
                    material.uniforms.uDimFactor.value = 1.0;
                }
                material.visible = true;
            }
            material.needsUpdate = true;
        }
    }, [isFocused, searchActive, material]);
 
    useEffect(() => {
        return () => {
            if (geometry) geometry.dispose();
            if (material) material.dispose();
        };
    }, [geometry, material]);
 
    if (!geometry || searchActive) return null;
 
    return (
        <points
            ref={materialRef}
            geometry={geometry}
            material={material}
            renderOrder={0}
        />
    );
}
 