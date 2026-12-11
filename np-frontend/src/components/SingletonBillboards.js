// src/components/SingletonBillboards.js
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { getSingletonsBin } from "../api/api";
 
const vertexShader = `
    attribute vec3 color;
    varying vec3 vColor;
    uniform float uBaseScale;
    void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = uBaseScale * (150.0 / -mvPosition.z);
    }
`;
 
const fragmentShader = `
    varying vec3 vColor;
    uniform float uOpacity;
    uniform float uDimFactor;
    void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        if (dot(centered, centered) > 0.25) discard;
        // True color dimming while keeping opacity solid
        gl_FragColor = vec4(vColor * uDimFactor, uOpacity);

    }
`;
 
export default function SingletonBillboards({ isFocused, onClusterClick, searchActive = false }) {
    const [bufferData, setBufferData] = useState(null);
    const materialRef = useRef();
 
    useEffect(() => {
        let isCancelled = false;
        async function fetchSingletons() {
            try {
                const data = await getSingletonsBin();
                if (!isCancelled && data.clusterIds.length > 0) {
                    setBufferData(data);
                }
            } catch (err) {
                console.error("Failed to load singleton billboards:", err);
            }
        }
        fetchSingletons();
        return () => { isCancelled = true; };
    }, []);
 
    const geometry = useMemo(() => {
        if (!bufferData) return null;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(bufferData.positions, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(bufferData.colors, 3));
        geo.computeBoundingSphere();
        return geo;
    }, [bufferData]);
 
    const material = useMemo(() => {
        return new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: true,
            uniforms: {
                uOpacity: { value: 1.0 },
                uBaseScale: { value: 1.0 },
                uDimFactor: { value: 1.0 }
            }
        });
    }, []);
 
    useEffect(() => {
        if (material) {
            if (isFocused) {
                material.uniforms.uOpacity.value = 0.05;
                material.uniforms.uDimFactor.value = 0.15;
            } else if (searchActive) {
                material.uniforms.uOpacity.value = 1.0;
                material.uniforms.uDimFactor.value = 0.35;
            } else {
                material.uniforms.uOpacity.value = 1.0;
                material.uniforms.uDimFactor.value = 1.0;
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
 
    const handleClick = (e) => {
        // Prevent clicking when focused
        if (isFocused) return;
        e.stopPropagation();
 
        if (e.distance > 50) return;
 
        if (e.index !== undefined && bufferData) {
            const px = bufferData.positions[e.index * 3];
            const py = bufferData.positions[e.index * 3 + 1];
            const pz = bufferData.positions[e.index * 3 + 2];
            const pointPos = new THREE.Vector3(px, py, pz);
            const ray = e.ray;
            const distanceToRay = ray.distanceSqToPoint(pointPos);
            const allowableRadius = e.distance * 0.04; 
            const allowableRadiusSq = allowableRadius * allowableRadius;
 
            if (distanceToRay < allowableRadiusSq) { 
                const clusterId = bufferData.clusterIds[e.index];
                if (clusterId !== undefined && onClusterClick) {
                    onClusterClick(clusterId);
                }
            }
        }
    };
 
    if (!geometry) return null;
 
    return (
        <points
            ref={materialRef}
            geometry={geometry}
            material={material}
            onClick={handleClick}
            renderOrder={1}
        />
    );
}
 