import axios from "axios";
import { decode } from "@msgpack/msgpack";

// src/api.js

// Replace or override REACT_APP_API_URL in your environment as needed.
const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

// Tuned for this dataset/backend; adjust timeout or defaults as needed.
const api = axios.create({
    baseURL: API_BASE_URL,
    timeout: 100000,
});
 
// --------------------------------------------------
// Health
// --------------------------------------------------
export const healthCheck = async () => {
    const response = await api.get("/health");
    return response.data;
};

// --------------------------------------------------
// Initial View
// --------------------------------------------------
export const getInitialView = async () => {
    const response = await api.get("/initial-view");
    return response.data;
};

// --------------------------------------------------
// Region
// --------------------------------------------------
export const getRegion = async (x, y, z, radius = 20, limit = 500000) => {
    const response = await api.get("/region", {
        params: {x, y, z, radius, limit,},
    });
    return response.data;
};
 
// --------------------------------------------------
// Tier 4 Centroids (Global 2D Point Sprites)
// --------------------------------------------------
export const getAllCentroids = async () => {
    const response = await api.get("/tier4/centroids", {
        responseType: "arraybuffer",
    });
 
    const payload = decode(response.data);
 
    return payload.centroids.map(c => {
        // Create a fresh, aligned copy to prevent TypedArray offset errors
        const alignedCentroid = new Uint8Array(c.centroid);
        return {
            cluster_id: c.cluster_id,
            centroid: new Float32Array(alignedCentroid.buffer),
            density: c.density
        };
    });
};
 
// --------------------------------------------------
// Region Meshes (Binary MessagePack)
// --------------------------------------------------
export async function getRegionMeshes(x, y, z, radius, limit, tier) {
    const response = await fetch(`${API_BASE_URL}/region-meshes-bin?x=${x}&y=${y}&z=${z}&radius=${radius}&limit=${limit}&tier=${tier}`);
    const buffer = await response.arrayBuffer();

    console.log("Response buffer byteLength:", buffer.byteLength);
 
    const view = new DataView(buffer);
    let offset = 0;
    const meshCount = view.getUint32(offset, true);

    offset += 4;
    console.log("Parsed meshCount:", meshCount);
 
    const results = [];
    for (let i = 0; i < meshCount; i++) {
        const cluster_id = view.getUint32(offset, true); offset += 4;
        const vLen = view.getUint32(offset, true); offset += 4;
        const fLen = view.getUint32(offset, true); offset += 4;
        const nLen = view.getUint32(offset, true); offset += 4;
        const cLen = view.getUint32(offset, true); offset += 4;
 
        console.log(`Mesh ${cluster_id} lengths -> vLen: ${vLen}, fLen: ${fLen}, nLen: ${nLen}, cLen: ${cLen}, current offset: ${offset}`);
 
        const vertices = new Float32Array(buffer, offset, vLen / 4); offset += vLen;
        const faces = new Uint32Array(buffer, offset, fLen / 4); offset += fLen;
        const normals = nLen > 0 ? new Float32Array(buffer, offset, nLen / 4) : null; offset += nLen;
        const colors = cLen > 0 ? new Float32Array(buffer, offset, cLen / 4) : null; offset += cLen;

        results.push({ cluster_id, vertices, faces, normals, colors });
    }
    return { results };
}
 
// --------------------------------------------------
// Cluster
// --------------------------------------------------
export const getCluster = async (clusterID) => {
    const response = await api.get(`/cluster/${clusterID}`);
    return response.data;
};

// --------------------------------------------------
// Compound
// --------------------------------------------------
export const getCompound = async (npID) => {
    const response = await api.get(`/compound/${encodeURIComponent(npID)}`);
    return response.data;
};

// --------------------------------------------------
// Single Mesh (Raw Octet-Stream)
// --------------------------------------------------
export const getMesh = async (clusterId, tier = 1) => {
    const response = await api.get(`/mesh/${clusterId}/tier/${tier}`, {
        responseType: "arraybuffer"
    });

    const buffer = response.data;

    const headerView = new DataView(buffer);
    const vBytes = headerView.getUint32(0, true);
    const fBytes = headerView.getUint32(4, true);
    const nBytes = headerView.getUint32(8, true);
    const cBytes = headerView.getUint32(12, true); 

    let offset = 16;
    const rawVerticesBuffer = buffer.slice(offset, offset + vBytes); offset += vBytes;
    const rawFacesBuffer = buffer.slice(offset, offset + fBytes); offset += fBytes;
    const rawNormalsBuffer = buffer.slice(offset, offset + nBytes); offset += nBytes;
    const rawColorsBuffer = buffer.slice(offset, offset + cBytes);
    
    return {
        cluster_id: clusterId,
        vertices: new Float32Array(rawVerticesBuffer),
        faces: new Uint32Array(rawFacesBuffer),
        normals: nBytes > 0 ? new Float32Array(rawNormalsBuffer) : null,
        colors: cBytes > 0 ? new Float32Array(rawColorsBuffer) : null 
    };
};

// --------------------------------------------------
// Singleton Billboards
// --------------------------------------------------
export const getSingletonsBin = async () => {
    const response = await fetch(`${API_BASE_URL}/compounds/singletons-bin`);
    if (!response.ok) throw new Error("Failed to fetch singletons");
    const buffer = await response.arrayBuffer();
    const pointCount = buffer.byteLength / 28; // 28 bytes per point
    const view = new DataView(buffer);
    const clusterIds = new Uint32Array(pointCount);
    const positions = new Float32Array(pointCount * 3);
    const colors = new Float32Array(pointCount * 3);
    let offset = 0;

    for (let i = 0; i < pointCount; i++) {
        clusterIds[i] = view.getUint32(offset, true); offset += 4;
        positions[i * 3]     = view.getFloat32(offset, true); offset += 4;
        positions[i * 3 + 1] = view.getFloat32(offset, true); offset += 4;
        positions[i * 3 + 2] = view.getFloat32(offset, true); offset += 4;
        colors[i * 3]     = view.getFloat32(offset, true); offset += 4;
        colors[i * 3 + 1] = view.getFloat32(offset, true); offset += 4;
        colors[i * 3 + 2] = view.getFloat32(offset, true); offset += 4;
    }
    return { clusterIds, positions, colors };
};

// --------------------------------------------------
// Global Search
// --------------------------------------------------
export const getFilterBounds = async () => {
    const response = await api.get("/search/bounds");
    return response.data; 
};

export const searchClusters = async (filters) => {
    try {
        const response = await fetch(`${API_BASE_URL}/search/clusters`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(filters)
        });
 
        if (!response.ok) {
            throw new Error(`Search request failed with status: ${response.status}`);
        }
 
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength === 0) {
            return new Float32Array(0); 
        }
        return new Float32Array(buffer);
    } catch (error) {
        console.error("Error fetching binary search results:", error);
        return new Float32Array(0); 
    }
};
 

export const getClusterMatches = async (clusterId, filters) => {
    const response = await api.post(`/cluster/${clusterId}/matches`, filters);
    return response.data; // Array of IDs
};

// --------------------------------------------------
// Cluster Statistics
// --------------------------------------------------
export const getClusterStats = async (clusterID) => {
    const response = await api.get(`/cluster/${clusterID}/stats`);
    return response.data;
};

// --------------------------------------------------
// PDF Report Generation
// --------------------------------------------------
export const downloadSimilarityReport = async (npcId, k = 50) => {
    const safeK = Math.min(100, Math.max(10, parseInt(k, 10) || 50));
    const response = await api.get(`/compound/${encodeURIComponent(npcId)}/report.pdf`, {
        params: { k: safeK },
        responseType: "blob"
    });

    const url = window.URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }));
    const link = document.createElement("a");

    link.href = url;
    link.setAttribute("download", `${npcId}_KNN${safeK}_Report.pdf`);
    document.body.appendChild(link);
    link.click();
    link.parentNode.removeChild(link);
    window.URL.revokeObjectURL(url);
};
 
// --------------------------------------------------
// Custom Similarity Space (Novel Compound / Fragment)
// --------------------------------------------------
export const queryCustomSimilaritySpace = async ({
    queryStructure,
    mode = "compound",
    topK = 50,
    includePdf = true
}) => {
    const safeK = mode === "compound"
        ? Math.min(100, Math.max(10, parseInt(topK, 10) || 50))
        : 50;

    const response = await api.post("/compound/custom-similarity-space", {
        query_structure: queryStructure,
        mode,
        top_k: safeK,
        include_pdf: includePdf
    });

    const data = response.data;

    // 1. If PDF was requested, download it first
    if (includePdf && data.pdf_b64) {
        const pdfBin = window.atob(data.pdf_b64);
        const pdfBytes = new Uint8Array(pdfBin.length);
        for (let i = 0; i < pdfBin.length; i++) {
            pdfBytes[i] = pdfBin.charCodeAt(i);
        }
        const blob = new Blob([pdfBytes], { type: "application/pdf" });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", data.pdf_filename || "Custom_Similarity_Report.pdf");
        document.body.appendChild(link);
        link.click();
        link.parentNode.removeChild(link);
        window.URL.revokeObjectURL(url);
    }

    // 2. Decode stride-6 Float32Array (x, y, z, r, g, b) for GlobalSearchPoints
    let points = new Float32Array(0);
    if (data.points_b64) {
        const binStr = window.atob(data.points_b64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
            bytes[i] = binStr.charCodeAt(i);
        }
        points = new Float32Array(bytes.buffer);
    }

    return {
        mode: data.mode,
        matchCount: data.match_count || 0,
        matchedIds: data.matched_ids || [],
        points,
        projectedCoord: data.projected_coord || null
    };
};

// --------------------------------------------------
// CSV Database Exports (Global, Search, Similarity, Cluster)
// --------------------------------------------------
const triggerBlobDownload = (blob, filename) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.parentNode.removeChild(link);
    window.URL.revokeObjectURL(url);
};

export const exportGlobalCsv = () => {
    const link = document.createElement("a");
    link.href = `${API_BASE_URL}/export/global`;
    link.setAttribute("download", "NP_Centric_Database_Full.csv");
    document.body.appendChild(link);
    link.click();
    link.parentNode.removeChild(link);
};

export const exportClusterCsv = (clusterId) => {
    const link = document.createElement("a");
    link.href = `${API_BASE_URL}/export/cluster/${encodeURIComponent(clusterId)}`;
    link.setAttribute("download", `NP_Centric_Cluster_${clusterId}_Export.csv`);
    document.body.appendChild(link);
    link.click();
    link.parentNode.removeChild(link);
};

export const exportSearchCsv = async (filters) => {
    const response = await fetch(`${API_BASE_URL}/export/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(filters)
    });
    if (!response.ok) {
        throw new Error(`Search CSV export failed (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    triggerBlobDownload(blob, "NP_Centric_Search_Export.csv");
};

export const exportSimilarityCsv = async (npcIds, mode = "compound") => {
    const response = await fetch(`${API_BASE_URL}/export/similarity`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ npc_ids: npcIds, mode })
    });
    if (!response.ok) {
        throw new Error(`Similarity CSV export failed (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const modeTag = mode === "compound" ? "Novel_Compound" : "Fragment";
    triggerBlobDownload(blob, `NP_Centric_${modeTag}_Similarity_Export.csv`);
};