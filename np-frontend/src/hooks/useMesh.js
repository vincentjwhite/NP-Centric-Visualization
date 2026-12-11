// src/hooks/useMesh.js
import { useEffect, useState } from "react";
import { getMesh } from "../api/api";
 
export default function useMesh(clusterId, tier = 1) {
    const [mesh, setMesh] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
 
    useEffect(() => {
        if (!clusterId) {
            setMesh(null);
            setLoading(false);
            setError(null);
            return;
        }
 
        let cancelled = false;
 
        async function fetchMesh() {
            setLoading(true);
            setError(null);
            try {
                const data = await getMesh(clusterId, tier);
                if (!cancelled) {
                    setMesh(data);
                }
            } catch (err) {
                if (!cancelled) {
                    console.error("Failed to load focused mesh:", err);
                    setError(err);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }
        fetchMesh();
 
        return () => {
            cancelled = true;
        };
    }, [clusterId, tier]);
    return { mesh, loading, error };
}
 