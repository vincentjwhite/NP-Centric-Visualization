// src/components/ClusterRenderer.js
import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

export default function ClusterRenderer({ onClusterClick, onLoaded, faded, focusedClusterId, searchActive }) {
    const instanceMap = useRef(new Map());
    const clusterToInstanceMap = useRef(new Map());
    const hiddenInstanceIdRef = useRef(null);
    const onLoadedRef = useRef(onLoaded);
    onLoadedRef.current = onLoaded;

    const batchMesh = useMemo(() => {
        const mat = new THREE.MeshMatcapMaterial({ vertexColors: true, side: THREE.FrontSide });
        const mesh = new THREE.BatchedMesh(500000, 50000000, 150000000, mat);
        mesh.frustumCulled = true;
        return mesh;
    }, []);

    // INSTANT BACKGROUND FADING
    useEffect(() => {
        if (!batchMesh) return;

        if (faded) {
            // A specific cluster is clicked (Focused View)
            batchMesh.material.transparent = false;
            batchMesh.material.depthWrite = true;
            batchMesh.material.color.setScalar(0.15);
            batchMesh.material.opacity = 1.0;
        } else if (searchActive) {
            // Active Search: dimmed to 35% luminance
            batchMesh.material.transparent = false;
            batchMesh.material.depthWrite = true;
            batchMesh.material.color.setScalar(0.35);
            batchMesh.material.opacity = 1.0;
        } else {
            // Normal Global View
            batchMesh.material.transparent = false;
            batchMesh.material.depthWrite = true;
            batchMesh.material.color.setScalar(1.0);
            batchMesh.material.opacity = 1.0;
        }
        batchMesh.material.needsUpdate = true;
    }, [faded, searchActive, batchMesh]);

    // HIDE THE FOCUSED CLUSTER FROM THE BATCHED MESH
    useEffect(() => {
        if (!batchMesh) return;

        // 1. If we previously hid an instance, unhide it first
        if (hiddenInstanceIdRef.current !== null) {
            batchMesh.setVisibleAt(hiddenInstanceIdRef.current, true);
            hiddenInstanceIdRef.current = null;
        }

        // 2. Hide the newly focused cluster so it doesn't show under the wireframe
        if (focusedClusterId !== null) {
            const instanceId = clusterToInstanceMap.current.get(focusedClusterId);
            if (instanceId !== undefined) {
                batchMesh.setVisibleAt(instanceId, false);
                hiddenInstanceIdRef.current = instanceId;
            }
        }
    }, [focusedClusterId, batchMesh]);


useEffect(() => {
        let isCancelled = false;
        async function fetchTheEntireUniverse() {
            try {
                const url = `${API_BASE_URL}/region-meshes-bin?x=0&y=0&z=0&radius=999999&limit=500000&tier=2`;

                const response = await fetch(url);
                if (!response.ok || isCancelled) {
                    if (!isCancelled) onLoadedRef.current?.();
                    return;
                }

                const buffer = await response.arrayBuffer();
                if (buffer.byteLength < 4) {
                    if (!isCancelled) onLoadedRef.current?.();
                    return;
                }

                const view = new DataView(buffer);
                let offset = 0;
                const meshCount = view.getUint32(offset, true);
                offset += 4;

                let addedNewGeometry = false;
                for (let i = 0; i < meshCount; i++) {
                    if (offset + 20 > buffer.byteLength) break;

                    const cluster_id = view.getUint32(offset, true); offset += 4;
                    const vLen = view.getUint32(offset, true); offset += 4;
                    const fLen = view.getUint32(offset, true); offset += 4;
                    const nLen = view.getUint32(offset, true); offset += 4;
                    const cLen = view.getUint32(offset, true); offset += 4;

                    if (offset + vLen + fLen + nLen + cLen > buffer.byteLength) break;
                    const vertices = new Float32Array(buffer, offset, vLen / 4); offset += vLen;
                    const faces = new Uint32Array(buffer, offset, fLen / 4); offset += fLen;
                    const normals = nLen > 0 ? new Float32Array(buffer, offset, nLen / 4) : null; offset += nLen;
                    const colors = cLen > 0 ? new Float32Array(buffer, offset, cLen / 4) : null; offset += cLen;

                    const geom = new THREE.BufferGeometry();
                    geom.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
                    geom.setIndex(new THREE.BufferAttribute(faces, 1));
                    if (normals) geom.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
                    if (colors) geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
                    geom.computeBoundingBox();
                    geom.computeBoundingSphere();
                    try {
                        const geometryId = batchMesh.addGeometry(geom);
                        const instanceId = batchMesh.addInstance(geometryId);

                        instanceMap.current.set(instanceId, cluster_id);
                        clusterToInstanceMap.current.set(cluster_id, instanceId);

                        addedNewGeometry = true;
                    } catch (e) {
                        geom.dispose();
                        break;
                    }
                    geom.dispose();
                }

                if (addedNewGeometry) {
                    batchMesh.computeBoundingBox();
                    batchMesh.computeBoundingSphere();
                }
                if (!isCancelled) onLoadedRef.current?.();
            } catch (err) {
                if (!isCancelled) onLoadedRef.current?.();
            }
        }
        fetchTheEntireUniverse();
        return () => { isCancelled = true; };
    }, [batchMesh]);

    const handleClick = (e) => {
        if (faded) return;
        e.stopPropagation();

        if (e.distance > 200) return;
        
        const intersect = e.intersections?.[0] || e;
        const targetId = intersect.batchId !== undefined ? intersect.batchId : intersect.instanceId;
        if (targetId !== undefined) {
            const clusterId = instanceMap.current.get(targetId);
            if (clusterId !== undefined) onClusterClick(clusterId);
        }
    };
    return <primitive object={batchMesh} onClick={handleClick} />;
}