// src/components/CameraTracker.js
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
 
export default function CameraTracker({ onCameraStop }) {
    const lastQueryPosRef = useRef(new THREE.Vector3());
    const lastCheckTime = useRef(0); 
 
    useFrame(({ controls, camera }) => {
        const now = Date.now();

        // Throttle checks to 4 times a second (250ms)
        if (now - lastCheckTime.current > 250) {
            const focalPoint = camera.position.clone();
 
            const moved = focalPoint.distanceToSquared(lastQueryPosRef.current) > 25.0;
 
            if (moved) {
                lastQueryPosRef.current.copy(focalPoint);
                lastCheckTime.current = now;
 
                const target = controls?.target ? controls.target.clone() : focalPoint;
                const distance = camera.position.distanceTo(target);
 
                onCameraStop(focalPoint, distance, target);
            }
        }
    });
    return null;
}
 
 
 
 