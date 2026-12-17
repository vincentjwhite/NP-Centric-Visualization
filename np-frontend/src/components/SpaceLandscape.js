// src/components/SpaceLandscape.js
import React, { Suspense, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { FlyControls, OrbitControls, PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";
import ClusterMeshes from "./ClusterMeshes";
import CompoundPoints from "./CompoundPoints";
import KNNEdges from "./KNNEdges";
import ClusterRenderer from "./ClusterRenderer";
import useMesh from "../hooks/useMesh";
import useCluster from "../hooks/useCluster";
import CameraTracker from "./CameraTracker";
import GlobalSearchPoints from "./GlobalSearchPoints";
import GlobalPoints from "./GlobalPoints";
import SingletonBillboards from "./SingletonBillboards";
import ProjectedCompoundMarker from "./ProjectedCompoundMarker";

function getMeshBounds(mesh) {
    if (!mesh || !mesh.vertices) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(mesh.vertices), 3)
    );
    geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere.clone();
    geometry.dispose();
    return sphere;
}

// Click-to-Focus
function FocusCamera({ focusSphere }) {
    const hasInitialized = useRef(false);
    useEffect(() => {
        hasInitialized.current = false;
    }, [focusSphere]);
    useFrame(({ camera }) => {
        if (!focusSphere || hasInitialized.current) return;
        const center = focusSphere.center;
        const radius = Math.max(focusSphere.radius, 0.25);
        const viewingDistance = Math.max(radius * 3.5, 2.0);
        const currentDirection = new THREE.Vector3();
        camera.getWorldDirection(currentDirection);
        currentDirection.negate();
        const destPos = center.clone().add(currentDirection.multiplyScalar(viewingDistance));
        camera.position.copy(destPos);
        camera.lookAt(center);
        hasInitialized.current = true;
    });
    return null;
}

// Fly to Compound
function CompoundCameraFly({ focusedCompound, searchFlyTarget }) {
    const isFlying = useRef(false);
    const targetPos = useRef(new THREE.Vector3());

    useEffect(() => {
        if (focusedCompound) {
            targetPos.current.set(
                focusedCompound.x_global,
                focusedCompound.y_global,
                focusedCompound.z_global
            );
            isFlying.current = true;
        } else if (searchFlyTarget) {
            targetPos.current.set(searchFlyTarget.x, searchFlyTarget.y, searchFlyTarget.z);
            isFlying.current = true;
        } else {
            isFlying.current = false;
        }
    }, [focusedCompound, searchFlyTarget]);

    useFrame(({ camera }) => {
        if (isFlying.current) {
            const direction = camera.position.clone().sub(targetPos.current).normalize();
            if (direction.lengthSq() < 0.1) direction.set(0, 0, 1);
            const destPos = targetPos.current.clone().add(direction.multiplyScalar(0.5));
            camera.position.lerp(destPos, 0.08);
            camera.lookAt(targetPos.current);
            if (camera.position.distanceTo(destPos) < 0.05) {
                isFlying.current = false;
            }
        }
    });
    return null;
}

// Initial Camera
const INITIAL_CAMERA_POS = [800, -445, -480];
const INITIAL_CAMERA_TARGET = [60, -70, 250];

function InitialCameraSetup({ position, target }) {
    const { camera } = useThree();
    const [px, py, pz] = position;
    const [tx, ty, tz] = target;

    useEffect(() => {
        camera.position.set(px, py, pz);
        camera.lookAt(tx, ty, tz);
        camera.updateProjectionMatrix();
    }, [camera, px, py, pz, tx, ty, tz]);

    useEffect(() => {
        window.getCameraView = () => {
            const dir = new THREE.Vector3();
            camera.getWorldDirection(dir);
            const dist = camera.position.length() || 1000;
            const lookTarget = camera.position.clone().add(dir.multiplyScalar(dist));
            const posArr = camera.position.toArray().map((n) => Number(n.toFixed(1)));
            const tgtArr = lookTarget.toArray().map((n) => Number(n.toFixed(1)));
            console.log("INITIAL_CAMERA_POS =", JSON.stringify(posArr));
            console.log("INITIAL_CAMERA_TARGET =", JSON.stringify(tgtArr));
            return { position: posArr, target: tgtArr };
        };
        return () => { delete window.getCameraView; };
    }, [camera]);

    return null;
}

function SimilarityCameraReset({ resetTrigger }) {
    const { camera } = useThree();
    useEffect(() => {
        if (!resetTrigger) return;
        camera.position.set(...INITIAL_CAMERA_POS);
        camera.lookAt(...INITIAL_CAMERA_TARGET);
        camera.updateProjectionMatrix();
    }, [resetTrigger, camera]);
    return null;
}

export default function SpaceLandscape({
    focusedClusterId,
    focusedCompound,
    hoveredNeighborId,
    onClusterClick,
    onCompoundClick,
    isWireframe,
    onCameraStop,
    searchResults,
    searchFlyTarget,
    hoveredTrait,
    selectedTraits = [],
    similaritySpace = null
}) {
    const isClusterFocused = focusedClusterId !== null;
    const flyControlsRef = useRef(null);
    const [isUniverseLoading, setIsUniverseLoading] = useState(true);
    const [canvasReady, setCanvasReady] = useState(false);

    useEffect(() => {
        const frameId = requestAnimationFrame(() => setCanvasReady(true));
        return () => cancelAnimationFrame(frameId);
    }, []);

    const isSimilarityActive = Boolean(similaritySpace?.active);
    const activeSearchPoints = isSimilarityActive ? similaritySpace.points : searchResults;
    const isSearchActive = Boolean(
        (activeSearchPoints && activeSearchPoints.length > 0) || isSimilarityActive
    );
    const handleUniverseLoaded = useCallback(() => {
        setIsUniverseLoading(false);
    }, []);

    useEffect(() => {
        const resetControls = () => {
            if (flyControlsRef.current) {
                const fc = flyControlsRef.current;
                fc.mouseStatus = 0;
                fc.moveState = { up: 0, down: 0, left: 0, right: 0, forward: 0, back: 0, pitchUp: 0, pitchDown: 0, yawLeft: 0, yawRight: 0, rollLeft: 0, rollRight: 0 };
                if (fc.updateMovementVector) fc.updateMovementVector();
                if (fc.updateRotationVector) fc.updateRotationVector();
            }
        };
        window.addEventListener("mouseup", resetControls);
        window.addEventListener("blur", resetControls);
        return () => {
            window.removeEventListener("mouseup", resetControls);
            window.removeEventListener("blur", resetControls);
        };
    }, []);

    const { mesh: focusedMesh, loading: focusedMeshLoading } = useMesh(focusedClusterId, 1);
    const { clusterData, loading: clusterLoading } = useCluster(focusedClusterId);

    const focusSphere = useMemo(() => {
        if (!focusedMesh) return null;
        try { return getMeshBounds(focusedMesh); }
        catch (e) { return null; }
    }, [focusedMesh]);

    const orbitTarget = useMemo(() => {
        if (focusedCompound) {
            return new THREE.Vector3(focusedCompound.x_global, focusedCompound.y_global, focusedCompound.z_global);
        }
        if (focusSphere) {
            return focusSphere.center;
        }
        return new THREE.Vector3(0, 0, 0);
    }, [focusedCompound, focusSphere]);

    return (
        <div style={{ width: "100%", height: "100%", position: "relative" }}>
            {canvasReady && (
                <Canvas style={{ width: "100%", height: "100%" }}>
                    <color attach="background" args={["#111111"]} />
                    <CameraTracker onCameraStop={onCameraStop} />
                    <InitialCameraSetup
                        position={INITIAL_CAMERA_POS}
                        target={INITIAL_CAMERA_TARGET}
                    />
                    <SimilarityCameraReset resetTrigger={similaritySpace?.sessionId} />
                    <fog attach="fog" args={["#111111", 2000, 15000]} />
                    <ambientLight intensity={0.85} />
                    <directionalLight position={[200, 200, 200]} intensity={0.45} />
                    <PerspectiveCamera
                        makeDefault
                        position={INITIAL_CAMERA_POS}
                        fov={60}
                        near={0.0001}
                        far={20000}
                    />

                    {!isClusterFocused ? (
                        <FlyControls
                            ref={flyControlsRef}
                            makeDefault
                            movementSpeed={25}
                            rollSpeed={0.5}
                            dragToLook={true}
                        />
                    ) : (
                        <OrbitControls
                            makeDefault
                            target={orbitTarget}
                            enableDamping={false}
                            maxDistance={300}
                        />
                    )}

                    {focusSphere && <FocusCamera focusSphere={focusSphere} />}
                    <CompoundCameraFly
                        focusedCompound={focusedCompound}
                        searchFlyTarget={searchFlyTarget}
                    />

                    <Suspense fallback={null}>
                        <GlobalPoints
                            isFocused={isClusterFocused}
                            searchActive={isSearchActive}
                        />

                        <SingletonBillboards
                            isFocused={isClusterFocused}
                            onClusterClick={onClusterClick}
                            searchActive={isSearchActive}
                        />

                        <ClusterRenderer
                            onClusterClick={onClusterClick}
                            onLoaded={handleUniverseLoaded}
                            faded={isClusterFocused}
                            focusedClusterId={focusedClusterId}
                            searchActive={isSearchActive && !isClusterFocused}
                        />

                        {!isClusterFocused && activeSearchPoints && activeSearchPoints.length > 0 && (
                            <GlobalSearchPoints
                                positions={activeSearchPoints}
                                onResultClick={onCompoundClick}
                            />
                        )}

                        {!isClusterFocused && isSimilarityActive && similaritySpace?.projectedCoord && (
                            <ProjectedCompoundMarker coord={similaritySpace.projectedCoord} />
                        )}

                        {/* Tier 1 Mesh for Focused Cluster */}
                        {isClusterFocused && !focusedMeshLoading && focusedMesh && (
                            <ClusterMeshes
                                meshes={[focusedMesh]}
                                onClusterClick={() => {}}
                                isWireframe={isWireframe}
                            />
                        )}
                    </Suspense>

                    {/* Individual Compounds / KnnEdges inside the focused cluster */}
                    {isClusterFocused && !clusterLoading && clusterData?.results?.length > 0 && (
                        <>
                            <CompoundPoints
                                compounds={clusterData.results}
                                onCompoundClick={(clickedCompound) => {
                                    if (onCompoundClick) {
                                        onCompoundClick(clickedCompound, clusterData.results);
                                    }
                                }}
                                hoveredNeighborId={hoveredNeighborId}
                                selectedCompound={focusedCompound}
                                hoveredTrait={hoveredTrait}
                                selectedTraits={selectedTraits}
                            />
                            <KNNEdges
                                selectedCompound={focusedCompound}
                                compounds={clusterData.results}
                                hoveredNeighborId={hoveredNeighborId}
                            />
                        </>
                    )}
                </Canvas>
            )}

            {/* SEAMLESS LOADING OVERLAY */}
            {isUniverseLoading && (
                <div style={{
                    position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                    backgroundColor: '#111111', color: '#00bfff',
                    display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center',
                    zIndex: 9999, fontFamily: 'sans-serif'
                }}>
                    <h2 style={{ letterSpacing: '2px' }}>INITIALIZING CHEMICAL SPACE</h2>
                    <p style={{ opacity: 0.8, marginBottom: '8px' }}>Loading ~800,000 Compounds into VRAM...</p>
                    <p style={{ opacity: 0.5, fontSize: '0.9em', color: '#ffcc00' }}>(This may take about 1 minute)</p>
                </div>
            )}
        </div>
    );
}