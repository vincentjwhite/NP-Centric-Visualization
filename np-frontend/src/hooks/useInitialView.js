// src/hooks/InitialView.js
import { useEffect, useState } from "react";
import { getInitialView } from "../api/api";

export default function useInitialView() {
    const [initialView, setInitialView] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchInitialView = async () => {
            try {

                console.log("Fetching initial view...");
                const data = await getInitialView();
                console.log("Initial view data received:", data);
                
                setInitialView(data);
            } catch (err) {
                console.error("Failed to load initial view:", err);
                setError(err);
            } finally {
                setLoading(false);
            }
        };

        fetchInitialView();
    }, []);

    return {
        initialView,
        loading,
        error,
    };
}
 