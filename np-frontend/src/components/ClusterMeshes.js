// src/components/ClusterMeshes.js
import React, { useMemo, useEffect } from "react";
import * as THREE from "three";

const materialWithColors = new THREE.MeshMatcapMaterial({
    vertexColors: true,
    side: THREE.FrontSide
});
const materialWithoutColors = new THREE.MeshMatcapMaterial({
    color: "#00bfff",
    side: THREE.FrontSide
});

export default function ClusterMeshes({ meshes = [], onClusterClick = () => {}, isWireframe = false }) {
    useEffect(() => {
        materialWithColors.wireframe = isWireframe;
        materialWithColors.needsUpdate = true;
        
        materialWithoutColors.wireframe = isWireframe;
        materialWithoutColors.needsUpdate = true;
    }, [isWireframe]);
    
    const mergedGeometry = useMemo(() => {
        if (!meshes || meshes.length === 0) return null;

        let totalVertices = 0, totalFaces = 0;
        let hasAnyColors = false;

        for (let i = 0; i < meshes.length; i++) {
            if (!meshes[i].vertices || !meshes[i].faces) continue;
            totalVertices += meshes[i].vertices.length;
            totalFaces += meshes[i].faces.length;
            if (meshes[i].colors) hasAnyColors = true; // Check if the backend actually sent colors!
        }
        if (totalVertices === 0) return null;

        const mergedPositions = new Float32Array(totalVertices);
        const mergedNormals = new Float32Array(totalVertices);
        const mergedColors = new Float32Array(totalVertices);
        const mergedIds = new Float32Array(totalVertices / 3);
        const mergedIndices = new Uint32Array(totalFaces);

        let vOffset = 0, fOffset = 0, vertexCounter = 0;
        for (let i = 0; i < meshes.length; i++) {
            const mesh = meshes[i];
            if (!mesh.vertices || !mesh.faces) continue;
            
            const vLen = mesh.vertices.length;
            const fLen = mesh.faces.length;
            const numVerts = vLen / 3;

            mergedPositions.set(mesh.vertices, vOffset);
            if (mesh.normals) mergedNormals.set(mesh.normals, vOffset);
            if (mesh.colors) mergedColors.set(mesh.colors, vOffset);
            
            for (let v = 0; v < numVerts; v++) mergedIds[vertexCounter + v] = mesh.cluster_id || 0;
            for (let f = 0; f < fLen; f++) mergedIndices[fOffset + f] = mesh.faces[f] + vertexCounter;

            vOffset += vLen; fOffset += fLen; vertexCounter += numVerts;
        }

        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.BufferAttribute(mergedPositions, 3));
        
        if (totalVertices > 0 && mergedNormals[0] !== 0) { 
             geom.setAttribute("normal", new THREE.BufferAttribute(mergedNormals, 3));
        } else {
             geom.computeVertexNormals();
        }

        if (hasAnyColors) {
            geom.setAttribute("color", new THREE.BufferAttribute(mergedColors, 3));
        }
        
        geom.setAttribute("cluster_id", new THREE.BufferAttribute(mergedIds, 1));
        geom.setIndex(new THREE.BufferAttribute(mergedIndices, 1));
        return geom;
    }, [meshes]);

    useEffect(() => {
        return () => { if (mergedGeometry) mergedGeometry.dispose(); };
    }, [mergedGeometry]);

    const handleClick = (e) => {
        e.stopPropagation();
        if (e.face && mergedGeometry.attributes.cluster_id) {
            onClusterClick(mergedGeometry.attributes.cluster_id.getX(e.face.a));
        }
    };

    if (!mergedGeometry) return null;

    return (
        <mesh 
            geometry={mergedGeometry} 
            material={mergedGeometry.attributes.color ? materialWithColors : materialWithoutColors} 
            onClick={handleClick} 
        />
    );
}