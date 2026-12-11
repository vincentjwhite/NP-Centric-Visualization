// src/components/SimilarityReportModal.js
import React, { useState, useEffect } from "react";
import { queryCustomSimilaritySpace } from "../api/api";

export default function SimilarityReportModal({ isOpen, onClose, onEnterSimilaritySpace }) {
    const [mode, setMode] = useState("compound"); // "compound" | "fragment"
    const [structureInput, setStructureInput] = useState("");
    const [neighborCount, setNeighborCount] = useState(50);
    const [includePdf, setIncludePdf] = useState(true);
    const [isProcessing, setIsProcessing] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e) => {
            if (e.key === "Escape" && !isProcessing) onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [isOpen, isProcessing, onClose]);

    if (!isOpen) return null;

    const clampK = (val) => {
        const parsed = parseInt(val, 10);
        if (Number.isNaN(parsed)) return 50;
        return Math.min(100, Math.max(10, parsed));
    };

    const countRoughHeavyAtoms = (smi) => {
        return (smi.match(/[A-Z][a-z]?/g) || []).filter((a) => a !== "H").length;
    };

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        if (isProcessing) return;

        const term = structureInput.trim();
        if (!term) return;

        const activeK = mode === "compound" ? clampK(neighborCount) : 50;
        if (mode === "compound") setNeighborCount(activeK);

        if (mode === "fragment" && countRoughHeavyAtoms(term) < 4) {
            setErrorMsg("Fragment too small. Minimum of 4 heavy atoms required.");
            return;
        }

        setErrorMsg("");
        setIsProcessing(true);

        try {
            const result = await queryCustomSimilaritySpace({
                queryStructure: term,
                mode,
                topK: activeK,
                includePdf
            });

            setStructureInput("");
            setIsProcessing(false);
            onEnterSimilaritySpace(result);
        } catch (err) {
            const detail = err?.response?.data?.detail || err.message || "Similarity search failed.";
            setErrorMsg(detail);
            setIsProcessing(false);
        }
    };

    const backdropStyle = {
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.65)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 2000,
        fontFamily: "sans-serif"
    };

    const cardStyle = {
        width: isProcessing ? "320px" : "420px",
        maxWidth: "92vw",
        backgroundColor: "rgba(17, 17, 17, 0.96)",
        border: "1px solid #00bfff",
        borderRadius: "10px",
        padding: "20px",
        color: "#fff",
        boxShadow: "0 0 24px rgba(0, 191, 255, 0.25)"
    };

    const inputStyle = {
        width: "100%",
        padding: "10px",
        backgroundColor: "#222",
        border: "1px solid #00bfff",
        color: "#fff",
        borderRadius: "4px",
        boxSizing: "border-box",
        fontSize: "13px"
    };

    return (
        <div style={backdropStyle} onClick={() => !isProcessing && onClose()}>
            <div style={cardStyle} onClick={(e) => e.stopPropagation()}>
                {isProcessing ? (
                    <div style={{ textAlign: "center", padding: "12px 6px" }}>
                        <div style={{ fontSize: "16px", fontWeight: "bold", color: "#00bfff", marginBottom: "8px" }}>
                            {includePdf ? "Generating Similarity Report..." : "Scanning Similarity Space..."}
                        </div>
                        <div style={{ fontSize: "12px", color: "#aaa" }}>
                            {mode === "compound"
                                ? "Scanning global fingerprint matrix & projecting coordinates..."
                                : "Screening full-database substructure index..."}
                        </div>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", borderBottom: "1px solid #333", paddingBottom: "10px" }}>
                            <h3 style={{ margin: 0, color: "#00bfff", fontSize: "17px" }}>
                                Novel Similarity Space
                            </h3>
                            <button
                                type="button"
                                onClick={onClose}
                                style={{ background: "none", border: "none", color: "#aaa", fontSize: "20px", cursor: "pointer" }}
                            >
                                ×
                            </button>
                        </div>

                        {/* Mode Toggle */}
                        <div style={{ display: "flex", gap: "6px", marginBottom: "12px" }}>
                            <button
                                type="button"
                                onClick={() => { setMode("compound"); setErrorMsg(""); }}
                                style={{
                                    flex: 1, padding: "8px", fontSize: "13px", fontWeight: "bold", borderRadius: "4px", cursor: "pointer", border: "none",
                                    backgroundColor: mode === "compound" ? "#00bfff" : "#333",
                                    color: mode === "compound" ? "#111" : "#ccc"
                                }}
                            >
                                Novel Compound
                            </button>
                            <button
                                type="button"
                                onClick={() => { setMode("fragment"); setErrorMsg(""); }}
                                style={{
                                    flex: 1, padding: "8px", fontSize: "13px", fontWeight: "bold", borderRadius: "4px", cursor: "pointer", border: "none",
                                    backgroundColor: mode === "fragment" ? "#00bfff" : "#333",
                                    color: mode === "fragment" ? "#111" : "#ccc"
                                }}
                            >
                                Fragment
                            </button>
                        </div>

                        {/* Structure Input */}
                        <label style={{ fontSize: "13px", color: "#ccc", display: "block", marginBottom: "6px" }}>
                            {mode === "compound" ? "Novel Compound SMILES or InChI" : "Query Fragment SMILES or InChI (Min. 4 heavy atoms)"}
                        </label>
                        <input
                            type="text"
                            autoFocus
                            autoComplete="off"
                            value={structureInput}
                            onChange={(e) => { setStructureInput(e.target.value); if (errorMsg) setErrorMsg(""); }}
                            placeholder={mode === "compound" ? "Enter SMILES or InChI..." : "Enter fragment SMILES or InChI..."}
                            style={inputStyle}
                        />

                        {/* Neighbor Count (Novel Compound Only) */}
                        {mode === "compound" && (
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "14px", color: "#ccc" }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: "2px", lineHeight: 1.2 }}>
                                    <label htmlFor="modal-k-input" style={{ fontSize: "13px", color: "#ddd", margin: 0 }}>
                                        Number of Nearest Neighbors
                                    </label>
                                    <span style={{ fontSize: "11.5px", color: "#999" }}>
                                        Min: 10 &nbsp; Max: 100
                                    </span>
                                </div>
                                <input
                                    id="modal-k-input"
                                    type="number"
                                    min="10"
                                    max="100"
                                    value={neighborCount}
                                    onChange={(e) => setNeighborCount(e.target.value)}
                                    onBlur={() => setNeighborCount(clampK(neighborCount))}
                                    style={{ ...inputStyle, width: "74px", padding: "6px", textAlign: "center" }}
                                />
                            </div>
                        )}

                        {/* PDF Download Slide Switch */}
                        <div
                            onClick={() => setIncludePdf((prev) => !prev)}
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginTop: "14px",
                                cursor: "pointer",
                                userSelect: "none"
                            }}
                        >
                            <span style={{ fontSize: "13px", color: "#ddd" }}>
                                Generate PDF Report
                            </span>
                            <div
                                role="switch"
                                aria-checked={includePdf}
                                style={{
                                    width: "40px",
                                    height: "22px",
                                    borderRadius: "11px",
                                    backgroundColor: includePdf ? "#00bfff" : "#444",
                                    position: "relative",
                                    transition: "background-color 0.2s ease",
                                    flexShrink: 0
                                }}
                            >
                                <div
                                    style={{
                                        width: "16px",
                                        height: "16px",
                                        borderRadius: "50%",
                                        backgroundColor: "#fff",
                                        position: "absolute",
                                        top: "3px",
                                        left: includePdf ? "21px" : "3px",
                                        transition: "left 0.2s ease",
                                        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.4)"
                                    }}
                                />
                            </div>
                        </div>

                        {errorMsg && (
                            <div style={{
                                marginTop: "12px", backgroundColor: "rgba(231, 76, 60, 0.12)",
                                border: "1px solid rgba(231, 76, 60, 0.4)", padding: "8px",
                                borderRadius: "4px", fontSize: "12px", color: "#e74c3c"
                            }}>
                                {errorMsg}
                            </div>
                        )}

                        <div style={{ display: "flex", gap: "8px", marginTop: "16px" }}>
                            <button
                                type="button"
                                onClick={onClose}
                                style={{
                                    flex: 1, padding: "10px", backgroundColor: "#333", color: "#fff",
                                    border: "none", borderRadius: "4px", cursor: "pointer", fontSize: "13px"
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={!structureInput.trim()}
                                style={{
                                    flex: 2, padding: "10px", backgroundColor: "#00bfff", color: "#111",
                                    border: "none", borderRadius: "4px", fontWeight: "bold", fontSize: "13px",
                                    cursor: !structureInput.trim() ? "not-allowed" : "pointer",
                                    opacity: !structureInput.trim() ? 0.5 : 1
                                }}
                            >
                                {includePdf ? "Generate Report & Enter Space" : "Enter Similarity Space"}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}