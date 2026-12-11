// src/App.js
import React, { useState, useCallback, useEffect } from "react";
import "./App.css";
import SpaceLandscape from "./components/SpaceLandscape";
import useInitialView from "./hooks/useInitialView";
import MetadataPanel from "./components/MetadataPanel";
import GlobalSearchPanel from "./components/GlobalSearchPanel";
import {
    getFilterBounds,
    searchClusters,
    getRegion,
    getCluster,
    exportGlobalCsv,
    exportClusterCsv,
    exportSearchCsv,
    exportSimilarityCsv
} from "./api/api";
import ClusterStatsPanel from "./components/ClusterStatsPanel";
import SimilarityReportModal from "./components/SimilarityReportModal";

export default function App() {
    const { initialView, loading, error } = useInitialView();

    // --- STATE MANAGEMENT ---
    const [focusedClusterId, setFocusedClusterId] = useState(null);
    const [focusedCompound, setFocusedCompound] = useState(null);
    const [hoveredNeighborId, setHoveredNeighborId] = useState(null);
    const [clusterCompounds, setClusterCompounds] = useState([]);
    const [isWireframe, setIsWireframe] = useState(false);
    const [cameraCoords, setCameraCoords] = useState({ x: 0, y: 0, z: 0 });
    const [filterBounds, setFilterBounds] = useState({});
    const [searchResults, setSearchResults] = useState(null);
    const [activeSearchFilters, setActiveSearchFilters] = useState(null);
    const [isSearching, setIsSearching] = useState(false);
    const [isExportingCsv, setIsExportingCsv] = useState(false);
    const [matchCount, setMatchCount] = useState(null);
    const [searchFlyTarget, setSearchFlyTarget] = useState(null);
    const [hoveredTrait, setHoveredTrait] = useState(null);
    const [selectedTraits, setSelectedTraits] = useState([]);
    const [isSimilarityModalOpen, setIsSimilarityModalOpen] = useState(false);
    const [similaritySpace, setSimilaritySpace] = useState({
        active: false,
        mode: null,
        matchCount: 0,
        matchedIds: [],
        points: null,
        projectedCoord: null,
        sessionId: 0
    });

    // --- EVENT HANDLERS ---
    useEffect(() => {
        let isMounted = true;
        async function loadBounds() {
            try {
                const bounds = await getFilterBounds();
                if (isMounted && bounds) {
                    setFilterBounds(bounds);
                }
            } catch (err) {
                console.error("Failed to load filter bounds:", err);
            }
        }
        loadBounds();
        return () => { isMounted = false; };
    }, []);

    const handleToggleTrait = useCallback((trait) => {
        if (!trait || !trait.key) return;
        setSelectedTraits((prev) => {
            const exists = prev.some((t) => t.key === trait.key);
            return exists
                ? prev.filter((t) => t.key !== trait.key)
                : [...prev, trait];
        });
    }, []);

    const handleClusterClick = useCallback((clusterId) => {
        if (clusterId === focusedClusterId) {
            setFocusedClusterId(null);
            setFocusedCompound(null);
            setClusterCompounds([]);
        } else {
            setFocusedClusterId(clusterId);
            setFocusedCompound(null);
            setClusterCompounds([]);
        }
        setHoveredNeighborId(null);
        setHoveredTrait(null);
        setSelectedTraits([]);
    }, [focusedClusterId]);

    const handleCompoundClick = useCallback(async (compoundOrX, currentCompoundsOrY, zCoord) => {
        setHoveredTrait(null);

        if (typeof compoundOrX === 'object' && compoundOrX !== null) {
            setFocusedCompound(compoundOrX);
            if (currentCompoundsOrY && currentCompoundsOrY.length > 0) {
                setClusterCompounds(currentCompoundsOrY);
            }
        } else if (typeof compoundOrX === 'number') {
            try {
                const x = compoundOrX;
                const y = currentCompoundsOrY;
                const z = zCoord;

                const data = await getRegion(x, y, z, 0.1, 1);

                if (data && data.results && data.results.length > 0) {
                    const foundCompound = data.results[0];
                    const clusterId = foundCompound["Cluster Assignment"];

                    setFocusedCompound(foundCompound);
                    setFocusedClusterId(clusterId);
                    setSelectedTraits([]);

                    if (clusterId) {
                        const clusterData = await getCluster(clusterId);
                        if (clusterData && clusterData.results) {
                            setClusterCompounds(clusterData.results);
                        }
                    }
                }
            } catch (err) {
                console.error("Failed to fetch compound and cluster context from search click", err);
            }
        }
    }, []);

    const handleReturnToGlobal = useCallback(() => {
        setFocusedClusterId(null);
        setFocusedCompound(null);
        setClusterCompounds([]);
        setHoveredNeighborId(null);
        setHoveredTrait(null);
        setSelectedTraits([]);
    }, []);

    const handleClosePanel = useCallback(() => {
        setFocusedCompound(null);
        setHoveredNeighborId(null);
    }, []);

    const handleSelectNeighbor = useCallback((neighborId) => {
        if (!clusterCompounds || clusterCompounds.length === 0) return;
        const target = clusterCompounds.find(
            c => String(c['NP Centric ID']).trim() === String(neighborId).trim()
        );
        if (target) {
            setFocusedCompound(target);
        } else {
            console.warn(`Could not find neighbor ID: ${neighborId}`);
        }
    }, [clusterCompounds]);

    const handleCameraStop = useCallback((focalPoint) => {
        setCameraCoords({
            x: focalPoint.x,
            y: focalPoint.y,
            z: focalPoint.z
        });
    }, []);

    const handleGlobalSearch = useCallback(async (filters) => {
        if (!filters || Object.keys(filters).length === 0) {
            setSearchResults(null);
            setActiveSearchFilters(null);
            setMatchCount(null);
            setSearchFlyTarget(null);
            return;
        }

        try {
            setIsSearching(true);
            setActiveSearchFilters(filters);
            setMatchCount(null);
            setSearchFlyTarget(null);

            const coordsArray = await searchClusters(filters);
            const count = Math.floor(coordsArray.length / 6);

            setSearchResults(coordsArray);

            if (count === 1) {
                setSearchFlyTarget({
                    x: coordsArray[0],
                    y: coordsArray[1],
                    z: coordsArray[2]
                });
            }

            setTimeout(() => {
                setMatchCount(count);
                setIsSearching(false);
            }, 150);

        } catch (err) {
            console.error("Search failed", err);
            setSearchResults(null);
            setMatchCount(0);
            setSearchFlyTarget(null);
            setIsSearching(false);
        }
    }, []);

    const handleEnterSimilaritySpace = useCallback((result) => {
        setSearchResults(null);
        setActiveSearchFilters(null);
        setMatchCount(null);
        setSearchFlyTarget(null);
        setFocusedClusterId(null);
        setFocusedCompound(null);
        setClusterCompounds([]);
        setHoveredNeighborId(null);
        setHoveredTrait(null);
        setSelectedTraits([]);
        setIsSimilarityModalOpen(false);

        setSimilaritySpace({
            active: true,
            mode: result.mode,
            matchCount: result.matchCount,
            matchedIds: result.matchedIds || [],
            points: result.points,
            projectedCoord: result.projectedCoord,
            sessionId: Date.now()
        });
    }, []);

    const handleExitSimilaritySpace = useCallback(() => {
        setSimilaritySpace({
            active: false,
            mode: null,
            matchCount: 0,
            matchedIds: [],
            points: null,
            projectedCoord: null,
            sessionId: 0
        });
        setFocusedClusterId(null);
        setFocusedCompound(null);
        setClusterCompounds([]);
        setHoveredNeighborId(null);
        setHoveredTrait(null);
        setSelectedTraits([]);
    }, []);

    const handleExportGlobalOrSearch = useCallback(async () => {
        if (isExportingCsv) return;

        if (!activeSearchFilters) {
            exportGlobalCsv();
            return;
        }

        try {
            setIsExportingCsv(true);
            await exportSearchCsv(activeSearchFilters);
        } catch (err) {
            console.error("Failed to export filtered search CSV:", err);
        } finally {
            setIsExportingCsv(false);
        }
    }, [activeSearchFilters, isExportingCsv]);

    const handleExportSimilarityCsv = useCallback(async () => {
        if (isExportingCsv || !similaritySpace.matchedIds?.length) return;
        try {
            setIsExportingCsv(true);
            await exportSimilarityCsv(similaritySpace.matchedIds, similaritySpace.mode);
        } catch (err) {
            console.error("Failed to export similarity CSV:", err);
        } finally {
            setIsExportingCsv(false);
        }
    }, [similaritySpace.matchedIds, similaritySpace.mode, isExportingCsv]);

    if (error) return <div className="status-overlay error">API Error</div>;
    if (loading) return <div className="status-overlay">Loading...</div>;

    return (
        <div className="app-container">
            {!focusedClusterId && !similaritySpace.active && (
                <GlobalSearchPanel
                    onSearch={handleGlobalSearch}
                    onClusterJump={(clusterId) => handleClusterClick(clusterId)}
                    onOpenSimilarityModal={() => setIsSimilarityModalOpen(true)}
                    onExportCsv={handleExportGlobalOrSearch}
                    hasActiveSearch={Boolean(activeSearchFilters)}
                    isExportingCsv={isExportingCsv}
                    bounds={filterBounds}
                    isSearching={isSearching}
                    matchCount={matchCount}
                    totalCompounds={initialView?.statistics?.total_compounds}
                />
            )}

            {similaritySpace.active && !focusedClusterId && (
                <div style={{
                    position: 'absolute', top: '20px', left: '20px', zIndex: 1000,
                    backgroundColor: 'rgba(17, 17, 17, 0.92)', border: '1px solid #00bfff',
                    borderRadius: '8px', padding: '14px 16px', color: '#fff', fontFamily: 'sans-serif',
                    display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '280px'
                }}>
                    <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#00bfff', lineHeight: '1.25' }}>
                        {similaritySpace.mode === 'compound' ? 'Novel Compound Similarity Space' : 'Fragment Similarity Space'}
                    </div>
                    <div style={{ fontSize: '13px', color: '#ccc', lineHeight: '1.4' }}>
                        {similaritySpace.mode === 'compound'
                            ? `Highlighting ${similaritySpace.matchCount} nearest neighbors and projected coordinate marker.`
                            : `Highlighting top ${similaritySpace.matchCount} substructure matches ranked by fragment heavy-atom coverage.`}
                    </div>
                    <button
                        onClick={handleExportSimilarityCsv}
                        disabled={isExportingCsv || !similaritySpace.matchedIds?.length}
                        className="return-button"
                        style={{
                            position: 'static',
                            width: '100%',
                            margin: 0,
                            padding: '8px 12px',
                            fontSize: '12px',
                            cursor: (isExportingCsv || !similaritySpace.matchedIds?.length) ? 'not-allowed' : 'pointer',
                            opacity: (isExportingCsv || !similaritySpace.matchedIds?.length) ? 0.5 : 1
                        }}
                    >
                        {isExportingCsv ? "Exporting CSV..." : "Export Similarity CSV"}
                    </button>
                    <button
                        onClick={handleExitSimilaritySpace}
                        className="return-button"
                        style={{
                            position: 'static',
                            width: '100%',
                            margin: 0,
                            padding: '8px 12px',
                            fontSize: '12px'
                        }}
                    >
                        Exit Similarity Space
                    </button>
                </div>
            )}

            {/* Cluster Statistics Panel */}
            {focusedClusterId && !focusedCompound && (
                <ClusterStatsPanel
                    clusterId={focusedClusterId}
                    onTraitHover={setHoveredTrait}
                    selectedTraits={selectedTraits}
                    onTraitToggle={handleToggleTrait}
                />
            )}

            {/* Camera Tracker UI Overlay */}
            <div style={{
                position: 'absolute', bottom: '20px', left: '20px',
                color: '#00bfff', backgroundColor: 'rgba(17, 17, 17, 0.8)',
                padding: '10px 15px', borderRadius: '6px', fontFamily: 'monospace',
                fontSize: '14px', zIndex: 1000, pointerEvents: 'none',
                border: '1px solid #00bfff', boxShadow: '0 0 10px rgba(0, 191, 255, 0.2)'
            }}>
                X: {cameraCoords.x.toFixed(1)} | Y: {cameraCoords.y.toFixed(1)} | Z: {cameraCoords.z.toFixed(1)}
            </div>

            {/* --- UI OVERLAYS --- */}
            {focusedClusterId && (
                <>
                    <button onClick={handleReturnToGlobal} className="return-button">
                        Return to Global View
                    </button>

                    <button
                        onClick={() => setIsWireframe(!isWireframe)}
                        className="return-button"
                        style={{ marginTop: '50px' }}
                    >
                        {isWireframe ? "Show Solid Mesh" : "Show Wireframe"}
                    </button>

                    <button
                        onClick={() => exportClusterCsv(focusedClusterId)}
                        className="return-button"
                        style={{ marginTop: '100px' }}
                    >
                        Export Cluster CSV
                    </button>
                </>
            )}

            {focusedCompound && (
                <MetadataPanel
                    compound={focusedCompound}
                    onClose={handleClosePanel}
                    onNeighborHover={(id) => setHoveredNeighborId(id)}
                    onNeighborOut={() => setHoveredNeighborId(null)}
                    onSelectNeighbor={handleSelectNeighbor}
                />
            )}

            <SimilarityReportModal
                isOpen={isSimilarityModalOpen}
                onClose={() => setIsSimilarityModalOpen(false)}
                onEnterSimilaritySpace={handleEnterSimilaritySpace}
            />

            {/* --- 3D CANVAS --- */}
            {initialView && (
                <SpaceLandscape
                    initialView={initialView}
                    focusedClusterId={focusedClusterId}
                    focusedCompound={focusedCompound}
                    onClusterClick={handleClusterClick}
                    onCompoundClick={handleCompoundClick}
                    hoveredNeighborId={hoveredNeighborId}
                    isWireframe={isWireframe}
                    onCameraStop={handleCameraStop}
                    searchResults={searchResults}
                    searchFlyTarget={searchFlyTarget}
                    hoveredTrait={hoveredTrait}
                    selectedTraits={selectedTraits}
                    similaritySpace={similaritySpace}
                />
            )}
        </div>
    );
}