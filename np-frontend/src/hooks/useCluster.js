// src/hooks/useCluster.js
import { useEffect, useState } from "react";
import { getCluster } from "../api/api";
 
export default function useCluster(clusterId) {
    const [clusterData, setClusterData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
 
    useEffect(() => {
        if (!clusterId) {
            setClusterData(null);
            setLoading(false);
            setError(null);
            return;
        }
 
        let cancelled = false;

        async function fetchCluster() {
            setLoading(true);
            setError(null);
 
            try {
                const data = await getCluster(clusterId);
                if (!cancelled) {
                    setClusterData(data);
                }
            } catch (err) {
                if (!cancelled) {
                    console.error("Failed to load cluster compounds:", err);
                    setError(err);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }
 
        fetchCluster();
 
        return () => {
            cancelled = true;

        };
    }, [clusterId]);
 
    return { clusterData, loading, error };
}
 