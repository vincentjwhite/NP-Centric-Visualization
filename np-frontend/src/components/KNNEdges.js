// src/components/KNNEdges.js
import React, { useMemo } from "react";
import { Line } from "@react-three/drei";
 
export default function KNNEdges({ selectedCompound, compounds = [], hoveredNeighborId }) {
    const compoundMap = useMemo(() => {
        const map = new Map();
        compounds.forEach(c => {
            const id = c['NP Centric ID'];
            if (id) {
                map.set(String(id).trim(), c);
            }
        });
        return map;
    }, [compounds]);
 
    const edges = useMemo(() => {
        if (!selectedCompound) return [];
 
        let neighbors = [];
        try {
            const rawNeighbors = selectedCompound['KNN_neighbors'] || selectedCompound['knn_neighbors'];
            if (rawNeighbors && typeof rawNeighbors === 'string') {
                neighbors = rawNeighbors.split(';').map(s => s.trim()).filter(s => s !== '');
            }
        } catch (e) {
            console.error("Failed to parse KNN_neighbors for edges", e);
            return [];
        }
 
        if (neighbors.length === 0) return [];
 
        const startNode = [selectedCompound.x_global, selectedCompound.y_global, selectedCompound.z_global];
        const edgeList = [];
 
        neighbors.forEach((neighborId) => {
            const neighbor = compoundMap.get(neighborId);
 
            if (neighbor) {
                const isHovered = hoveredNeighborId && String(hoveredNeighborId).trim() === neighborId;
                edgeList.push({
                    id: neighborId,
                    start: startNode,
                    end: [neighbor.x_global, neighbor.y_global, neighbor.z_global],
                    isHovered: isHovered
                });
            } else {
                console.warn("Could not find EXACT match for edge:", neighborId);
            }
        });

        return edgeList;
    }, [selectedCompound, compoundMap, hoveredNeighborId]);
 
    if (edges.length === 0) return null;

    return (
        <>
            {edges.map((edge, idx) => (
                <Line
                    key={idx}
                    points={[edge.start, edge.end]}
                    color={edge.isHovered ? "#ffff00" : "#00bfff"}
                    lineWidth={edge.isHovered ? 6 : 1.5}
                    transparent={true}
                    opacity={edge.isHovered ? 1.0 : 0.6}
                    depthTest={false}
                    renderOrder={998}
                />
            ))}
        </>
    );
}
 
 