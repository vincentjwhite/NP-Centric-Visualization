// src/components/GlobalSearchPoints.js
import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
 
const vertexShader = `
    attribute vec3 color; // Receives the DB color
    uniform vec3 uHoveredPos;
    uniform float uHasHover;
    varying vec3 vColor;
    varying float vIsHovered;
    void main() {
        vColor = color; // Pass the DB color to the fragment shader
        float hoverDist = distance(position, uHoveredPos);
        vIsHovered = (uHasHover > 0.5 && hoverDist < 0.001) ? 1.0 : 0.0;
        vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewPosition;
        // Match your exact sizing from CompoundPoints
        if (vIsHovered > 0.5) {
            gl_PointSize = 10.0; 
        } else {
            gl_PointSize = 6.0;
        }
    }
`;
 
const fragmentShader = `
    varying vec3 vColor;
    varying float vIsHovered;
    void main() {

        // This math perfectly crops the square into a circle
        vec2 centered = gl_PointCoord - vec2(0.5);

        if (dot(centered, centered) > 0.25) {
            discard;
        }
 
        // Default to the cluster mesh color
        vec3 finalColor = vColor;
 
        // Turn white on hover to match CompoundPoints
        if (vIsHovered > 0.5) {
            finalColor = vec3(1.0, 1.0, 1.0);
        }
        gl_FragColor = vec4(finalColor, 1.0);
    }
`;
 
export default function GlobalSearchPoints({ positions, onResultClick }) {
    const pointsRef = useRef();
    const hoveredIndexRef = useRef(null);
    const geometry = useMemo(() => {
        const geo = new THREE.BufferGeometry();

        if (!positions || positions.length === 0) return geo;
 
        const pointCount = Math.floor(positions.length / 6);
        const posArray = new Float32Array(pointCount * 3);
        const colArray = new Float32Array(pointCount * 3);
 
        for (let i = 0; i < pointCount; i++) {
            let x = positions[i * 6], y = positions[i * 6 + 1], z = positions[i * 6 + 2];
            if (Number.isNaN(x)) x = 0; if (Number.isNaN(y)) y = 0; if (Number.isNaN(z)) z = 0;
            posArray[i * 3] = x; posArray[i * 3 + 1] = y; posArray[i * 3 + 2] = z;

            let r = positions[i * 6 + 3], g = positions[i * 6 + 4], b = positions[i * 6 + 5];
            if (Number.isNaN(r)) r = 0.5; if (Number.isNaN(g)) g = 0.5; if (Number.isNaN(b)) b = 0.5;
            colArray[i * 3] = r; colArray[i * 3 + 1] = g; colArray[i * 3 + 2] = b;
        }
        geo.setAttribute("position", new THREE.BufferAttribute(posArray, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(colArray, 3));
        return geo;
    }, [positions]);
 
    const material = useMemo(() => {
        return new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            fog: false,
            uniforms: {
                uHoveredPos: { value: new THREE.Vector3(0, 0, 0) },
                uHasHover: { value: 0.0 }
            }
        });
    }, []);
 
    // Cleanup geometry, material, and cursor on unmount
    useEffect(() => {
        return () => {
            geometry.dispose();
            material.dispose();
            document.body.style.cursor = "auto";

        };
    }, [geometry, material]);
 
    function handlePointerMove(event) {
        if (event.index !== undefined && event.index !== null) {
            if (hoveredIndexRef.current !== event.index) {
                hoveredIndexRef.current = event.index;

                const x = positions[event.index * 6];
                const y = positions[event.index * 6 + 1];
                const z = positions[event.index * 6 + 2];
 
                material.uniforms.uHoveredPos.value.set(x, y, z);
                material.uniforms.uHasHover.value = 1.0;
                document.body.style.cursor = "pointer";
            }
        }
    }
 
    function handlePointerOut(event) {
        hoveredIndexRef.current = null;
        material.uniforms.uHasHover.value = 0.0;
        document.body.style.cursor = "auto";
    }
 
    function handleClick(event) {
        event.stopPropagation();

        if (event.distance > 150) return;
        if (event.index !== undefined && event.index !== null && onResultClick) {
            const x = positions[event.index * 6];
            const y = positions[event.index * 6 + 1];
            const z = positions[event.index * 6 + 2];
            onResultClick(x, y, z);
        }
    }
 
    if (!positions || positions.length === 0) return null;
 
    return (
        <points
            ref={pointsRef}
            renderOrder={999}
            geometry={geometry}
            material={material}
            onPointerDown={handleClick}
            onPointerMove={handlePointerMove}
            onPointerOut={handlePointerOut}
            raycast={(raycaster, intersects) => {
                const camera = raycaster.camera;

                if (!geometry.boundingSphere) geometry.computeBoundingSphere();
                const center = geometry.boundingSphere ? geometry.boundingSphere.center : new THREE.Vector3();
                const distanceToCluster = camera.position.distanceTo(center);

                const dynamicThreshold = Math.max(distanceToCluster * 0.0005, 0.001);
                const oldThreshold = raycaster.params.Points.threshold;

                raycaster.params.Points.threshold = dynamicThreshold;
                THREE.Points.prototype.raycast.call(pointsRef.current, raycaster, intersects);
                raycaster.params.Points.threshold = oldThreshold;
            }}
        />
    );
}