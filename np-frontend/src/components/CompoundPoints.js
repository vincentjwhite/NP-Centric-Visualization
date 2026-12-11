// src/components/CompoundPoints.js
import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const vertexShader = `
    uniform vec3 uHoveredPos;
    uniform float uHasHover;
    uniform vec3 uSelectedPos;
    uniform float uHasSelected;
    uniform vec3 uNeighborHoverPos;
    uniform float uHasNeighborHover;

    attribute float aTraitState;

    varying float vIsHovered;
    varying float vIsSelected;
    varying float vIsNeighborHovered;
    varying float vTraitState;

    void main() {
        vTraitState = aTraitState;

        float hoverDist = distance(position, uHoveredPos);
        vIsHovered = (uHasHover > 0.5 && hoverDist < 0.001) ? 1.0 : 0.0;

        float selectDist = distance(position, uSelectedPos);
        vIsSelected = (uHasSelected > 0.5 && selectDist < 0.001) ? 1.0 : 0.0;

        float neighborDist = distance(position, uNeighborHoverPos);
        vIsNeighborHovered = (uHasNeighborHover > 0.5 && neighborDist < 0.001) ? 1.0 : 0.0;

        vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewPosition;

        // Size Priority: Selected/Hovered Compound > Trait Hover / Neighbor > Default (includes Clicked Trait)
        if (vIsSelected > 0.5 || vIsHovered > 0.5) {
            gl_PointSize = 12.0;
        } else if (vTraitState > 1.5 || vIsNeighborHovered > 0.5) {
            gl_PointSize = 10.0;
        } else {
            gl_PointSize = 6.0;
        }
    }
`;

const fragmentShader = `
    varying float vIsHovered;
    varying float vIsSelected;
    varying float vIsNeighborHovered;
    varying float vTraitState;

    void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        if (dot(centered, centered) > 0.25) {
            discard;
        }

        // Base: Carolina Blue
        vec3 color = vec3(0.294, 0.612, 0.827);

        // Color Priority: Selected/Hovered Compound (White) > Trait (Hovered or Clicked) / Neighbor (Yellow) > Base
        if (vIsSelected > 0.5 || vIsHovered > 0.5) {
            color = vec3(1.0, 1.0, 1.0);
        } else if (vTraitState > 0.5 || vIsNeighborHovered > 0.5) {
            color = vec3(1.0, 1.0, 0.0);
        }

        gl_FragColor = vec4(color, 1.0);
    }
`;

function compileTraitMatcher(trait) {
    if (!trait || !trait.column) return null;

    const column = trait.column;
    const isScaffold = column === "Murcko Scaffold";

    if (trait.isOther) {
        const excludeSet = new Set(
            (trait.excludeValues || []).map((v) =>
                isScaffold ? String(v).trim() : String(v).trim().toLowerCase()
            )
        );

        return (compound) => {
            const rawVal = compound[column];
            const strVal = rawVal !== null && rawVal !== undefined ? String(rawVal).trim() : "";

            if (isScaffold) {
                if (!strVal) return true;
                return !excludeSet.has(strVal);
            }

            if (!strVal) return true;
            const tokens = strVal.split("|").map((t) => t.trim().toLowerCase()).filter(Boolean);
            if (tokens.length === 0) return true;
            return !tokens.some((t) => excludeSet.has(t));
        };
    }

    const target = isScaffold
        ? String(trait.value || "").trim()
        : String(trait.value || "").trim().toLowerCase();

    return (compound) => {
        const rawVal = compound[column];
        if (rawVal === null || rawVal === undefined) return false;
        const strVal = String(rawVal).trim();
        if (!strVal) return false;

        if (isScaffold) {
            return strVal === target;
        }

        const tokens = strVal.split("|").map((t) => t.trim().toLowerCase()).filter(Boolean);
        return tokens.some((t) => t === target);
    };
}

export default function CompoundPoints({
    compounds = [],
    onCompoundClick = () => {},
    hoveredNeighborId = null,
    selectedCompound = null,
    hoveredTrait = null,
    selectedTraits = []
}) {
    const pointsRef = useRef();
    const hoveredIndexRef = useRef(null);

    const geometry = useMemo(() => {
        const positions = new Float32Array(compounds.length * 3);
        const traitStateArray = new Float32Array(compounds.length);

        compounds.forEach((compound, index) => {
            positions[index * 3] = compound.x_global;
            positions[index * 3 + 1] = compound.y_global;
            positions[index * 3 + 2] = compound.z_global;
            traitStateArray[index] = 0.0;
        });

        const nextGeometry = new THREE.BufferGeometry();
        nextGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        nextGeometry.setAttribute("aTraitState", new THREE.BufferAttribute(traitStateArray, 1));

        return nextGeometry;
    }, [compounds]);

    useEffect(() => {
        const attr = geometry.attributes.aTraitState;
        if (!attr) return;

        if (hoveredTrait) {
            const hoverMatcher = compileTraitMatcher(hoveredTrait);
            for (let i = 0; i < compounds.length; i++) {
                attr.setX(i, hoverMatcher && hoverMatcher(compounds[i]) ? 2.0 : 0.0);
            }
        } else if (selectedTraits && selectedTraits.length > 0) {
            const matchers = selectedTraits.map(compileTraitMatcher).filter(Boolean);
            for (let i = 0; i < compounds.length; i++) {
                let isSelected = false;
                for (let j = 0; j < matchers.length; j++) {
                    if (matchers[j](compounds[i])) {
                        isSelected = true;
                        break;
                    }
                }
                attr.setX(i, isSelected ? 1.0 : 0.0);
            }
        } else {
            for (let i = 0; i < compounds.length; i++) {
                attr.setX(i, 0.0);
            }
        }

        attr.needsUpdate = true;
    }, [hoveredTrait, selectedTraits, compounds, geometry]);

    const material = useMemo(() => {
        return new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            uniforms: {
                uHoveredPos: { value: new THREE.Vector3(0, 0, 0) },
                uHasHover: { value: 0.0 },
                uSelectedPos: { value: new THREE.Vector3(0, 0, 0) },
                uHasSelected: { value: 0.0 },
                uNeighborHoverPos: { value: new THREE.Vector3(0, 0, 0) },
                uHasNeighborHover: { value: 0.0 }
            }
        });
    }, []);

    useEffect(() => {
        return () => {
            geometry.dispose();
            material.dispose();
            document.body.style.cursor = "auto";
        };
    }, [geometry, material]);

    useEffect(() => {
        if (selectedCompound && selectedCompound.x_global !== undefined) {
            material.uniforms.uSelectedPos.value.set(
                selectedCompound.x_global,
                selectedCompound.y_global,
                selectedCompound.z_global
            );
            material.uniforms.uHasSelected.value = 1.0;
        } else {
            material.uniforms.uHasSelected.value = 0.0;
        }
    }, [selectedCompound, material]);

    useEffect(() => {
        if (hoveredNeighborId) {
            const targetId = String(hoveredNeighborId).trim();
            const neighbor = compounds.find(
                c => String(c['NP Centric ID']).trim() === targetId
            );

            if (neighbor) {
                material.uniforms.uNeighborHoverPos.value.set(
                    neighbor.x_global,
                    neighbor.y_global,
                    neighbor.z_global
                );
                material.uniforms.uHasNeighborHover.value = 1.0;
            }
        } else {
            material.uniforms.uHasNeighborHover.value = 0.0;
        }
    }, [hoveredNeighborId, compounds, material]);

    function handlePointerMove(event) {
        if (event.index !== undefined && event.index !== null) {
            if (hoveredIndexRef.current !== event.index) {
                hoveredIndexRef.current = event.index;
                const hoveredCompound = compounds[event.index];
                if (hoveredCompound) {
                    material.uniforms.uHoveredPos.value.set(
                        hoveredCompound.x_global,
                        hoveredCompound.y_global,
                        hoveredCompound.z_global
                    );
                    material.uniforms.uHasHover.value = 1.0;
                    document.body.style.cursor = "pointer";
                }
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
        if (event.index !== undefined && event.index !== null) {
            const chosen = compounds[event.index];
            if (chosen) {
                onCompoundClick(chosen);
            }
        }
    }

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
                const ray = raycaster.ray;
                const positionAttribute = geometry.attributes.position;

                if (!geometry.boundingSphere) geometry.computeBoundingSphere();
                const sphere = geometry.boundingSphere.clone();
                sphere.applyMatrix4(pointsRef.current.matrixWorld);

                sphere.radius = Math.max(sphere.radius, 1.0);

                if (ray.intersectSphere(sphere, new THREE.Vector3()) === null) return;

                const testPoint = new THREE.Vector3();
                const intersectPoint = new THREE.Vector3();

                const scaleFactor = 0.005;
                const minThreshold = 0.001;

                for (let i = 0; i < positionAttribute.count; i++) {
                    testPoint.fromBufferAttribute(positionAttribute, i);
                    testPoint.applyMatrix4(pointsRef.current.matrixWorld);

                    const distanceToCamera = camera.position.distanceTo(testPoint);
                    const dynamicThreshold = Math.max(distanceToCamera * scaleFactor, minThreshold);
                    const distanceSqToRay = ray.distanceSqToPoint(testPoint);

                    if (distanceSqToRay < dynamicThreshold * dynamicThreshold) {
                        ray.closestPointToPoint(testPoint, intersectPoint);
                        const distanceAlongRay = raycaster.ray.origin.distanceTo(intersectPoint);

                        if (distanceAlongRay < raycaster.near || distanceAlongRay > raycaster.far) continue;

                        intersects.push({
                            distance: distanceAlongRay,
                            distanceToRay: Math.sqrt(distanceSqToRay),
                            point: intersectPoint.clone(),
                            index: i,
                            face: null,
                            object: pointsRef.current
                        });
                    }
                }
            }}
        />
    );
}