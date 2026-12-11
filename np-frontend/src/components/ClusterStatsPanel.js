// src/components/ClusterStatsPanel.js
import React, { useEffect, useMemo, useState } from 'react';
import { getClusterStats } from '../api/api';
import './MetadataPanel.css';

const DetailRow = ({ label, value, std, unit = '' }) => {
    const displayValue = value !== null && value !== undefined ? value : '—';
    const displayStd = std !== null && std !== undefined ? ` ± ${std}` : '';
    const displayUnit = (value !== null && value !== undefined && unit) ? ` ${unit}` : '';

    return (
        <div className="detail-row">
            <span className="detail-label">{label}</span>
            <span className="detail-value">{displayValue}{displayStd}{displayUnit}</span>
        </div>
    );
};

const BarChartList = ({
    label,
    items,
    totalCompounds,
    dbColumn,
    onTraitHover,
    selectedKeys,
    onTraitToggle
}) => {
    const [hoveredIdx, setHoveredIdx] = useState(null);

    let rawItems = [];
    if (Array.isArray(items)) {
        rawItems = items;
    } else if (typeof items === 'string') {
        rawItems = items.replace(/[{}]/g, '').split(',').filter(i => i.trim() !== '');
    }

    if (rawItems.length === 0) return null;

    let parsedItems = rawItems.map(item => {
        const parts = item.split('|||');
        return {
            name: parts[0] ? parts[0].replace(/^"|"$/g, '').trim() : 'Unknown',
            count: parts[1] ? parseInt(parts[1], 10) : 0,
            isOther: false
        };
    });

    const top5Names = parsedItems.map(i => i.name);

    let top5Sum = 0;
    parsedItems.forEach(i => top5Sum += i.count);

    const otherCount = Math.max(0, totalCompounds - top5Sum);
    if (otherCount > 0) {
        parsedItems.push({ name: 'Other / Unclassified', count: otherCount, isOther: true });
    }

    return (
        <div style={{ marginBottom: '16px' }}>
            <span className="detail-label" style={{ display: 'block', marginBottom: '8px', color: '#fff', fontSize: '14px' }}>
                {label}
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {parsedItems.map((item, idx) => {
                    const percentage = Math.min(((item.count / totalCompounds) * 100), 100).toFixed(1);
                    const traitKey = item.isOther
                        ? `${dbColumn}:::__OTHER__`
                        : `${dbColumn}:::${item.name}`;

                    const traitPayload = item.isOther
                        ? { key: traitKey, column: dbColumn, isOther: true, excludeValues: top5Names }
                        : { key: traitKey, column: dbColumn, value: item.name, isOther: false };

                    const isHovered = hoveredIdx === idx;
                    const isSelected = selectedKeys.has(traitKey);
                    const isActive = isHovered || isSelected;
                    const barColor = isActive ? '#ffff00' : '#00bfff';

                    return (
                        <div
                            key={traitKey}
                            style={{
                                fontSize: '11px',
                                color: isActive ? '#fff' : '#ddd',
                                cursor: 'pointer',
                                padding: '3px 6px',
                                margin: '0 -6px',
                                borderRadius: '4px',
                                backgroundColor: isSelected ? 'rgba(255, 255, 0, 0.12)' : 'transparent',
                                borderLeft: isSelected ? '2px solid #ffff00' : '2px solid transparent',
                                transition: 'background-color 0.15s'
                            }}
                            onMouseEnter={() => {
                                setHoveredIdx(idx);
                                onTraitHover(traitPayload);
                            }}
                            onMouseLeave={() => {
                                setHoveredIdx(null);
                                onTraitHover(null);
                            }}
                            onClick={() => onTraitToggle(traitPayload)}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                                <span style={{
                                    fontStyle: item.isOther ? 'italic' : 'normal',
                                    fontWeight: isActive ? 'bold' : 'normal'
                                }}>
                                    {item.name}
                                </span>
                                <span style={{ color: barColor }}>{percentage}% ({item.count})</span>
                            </div>
                            <div style={{ width: '100%', height: '6px', backgroundColor: '#333', borderRadius: '3px', overflow: 'hidden' }}>
                                <div style={{ width: `${percentage}%`, height: '100%', backgroundColor: barColor, borderRadius: '3px' }} />
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

const ScaffoldImages = ({
    scaffolds,
    totalCompounds,
    onTraitHover,
    selectedKeys,
    onTraitToggle
}) => {
    const [hoveredIdx, setHoveredIdx] = useState(null);

    let rawItems = [];
    if (Array.isArray(scaffolds)) {
        rawItems = scaffolds;
    } else if (typeof scaffolds === 'string') {
        rawItems = scaffolds.replace(/[{}]/g, '').split(',').filter(i => i.trim() !== '');
    }

    if (rawItems.length === 0) return null;

    const parsedItems = rawItems.map(item => {
        const parts = item.split('|||');
        return {
            smi: parts[0] ? parts[0].replace(/^"|"$/g, '').trim() : '',
            count: parts[1] ? parseInt(parts[1], 10) : 0
        };
    });

    return (
        <div style={{ display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '10px' }}>
            {parsedItems.map((item, idx) => {
                const percentage = ((item.count / totalCompounds) * 100).toFixed(1);
                const traitKey = `Murcko Scaffold:::${item.smi}`;
                const traitPayload = {
                    key: traitKey,
                    column: 'Murcko Scaffold',
                    value: item.smi,
                    isOther: false
                };

                const isHovered = hoveredIdx === idx;
                const isSelected = selectedKeys.has(traitKey);
                const isActive = isHovered || isSelected;
                const highlightColor = isActive ? '#ffff00' : '#00bfff';

                return (
                    <div
                        key={traitKey}
                        style={{ minWidth: '120px', textAlign: 'center', cursor: 'pointer' }}
                        onMouseEnter={() => {
                            setHoveredIdx(idx);
                            onTraitHover(traitPayload);
                        }}
                        onMouseLeave={() => {
                            setHoveredIdx(null);
                            onTraitHover(null);
                        }}
                        onClick={() => onTraitToggle(traitPayload)}
                    >
                        <img
                            src={`https://www.simolecule.com/cdkdepict/depict/bow/svg?smi=${encodeURIComponent(item.smi)}&margin=1`}
                            alt="Murcko Scaffold"
                            className="structure-image"
                            style={{
                                maxWidth: '100px', height: '100px', padding: '5px', backgroundColor: 'white',
                                border: `2px solid ${isActive ? '#ffff00' : 'transparent'}`,
                                boxShadow: isSelected ? '0 0 8px rgba(255, 255, 0, 0.45)' : 'none',
                                borderRadius: '6px'
                            }}
                            onError={(e) => e.target.style.display = 'none'}
                        />
                        <div style={{ fontSize: '11px', color: highlightColor, marginTop: '4px', fontWeight: 'bold' }}>
                            {percentage}% ({item.count})
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default function ClusterStatsPanel({
    clusterId,
    onTraitHover,
    selectedTraits = [],
    onTraitToggle = () => {}
}) {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(false);

    const selectedKeys = useMemo(
        () => new Set(selectedTraits.map((t) => t.key)),
        [selectedTraits]
    );

    useEffect(() => {
        return () => {
            if (onTraitHover) onTraitHover(null);
        };
    }, [onTraitHover]);

    useEffect(() => {
        if (clusterId === null) return;
        let isMounted = true;

        const fetchStats = async () => {
            setLoading(true);
            try {
                const data = await getClusterStats(clusterId);
                if (isMounted) setStats(data);
            } catch (err) {
                if (isMounted) setStats(null);
            } finally {
                if (isMounted) setLoading(false);
            }
        };
        fetchStats();
        return () => { isMounted = false; };
    }, [clusterId]);

    if (loading) {
        return (
            <div className="metadata-panel" style={{ left: '20px', right: 'auto', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ color: '#aaa' }}>Loading cluster statistics...</span>
            </div>
        );
    }

    if (!stats) return null;

    const tc = parseInt(stats.total_compounds, 10);

    return (
        <div className="metadata-panel" style={{ left: '20px', right: 'auto', width: '380px' }}>
            <div className="panel-header">
                <h3>Cluster {clusterId} Stats</h3>
                <div style={{ fontSize: '12px', color: '#00bfff', marginTop: '4px' }}>
                    {tc.toLocaleString()} Compounds
                </div>
            </div>

            <div className="panel-content">

                {/* 1. CLUSTER INTEGRITY */}
                <div className="section-container">
                    <h4 className="section-title">Cluster Integrity Metrics</h4>
                    <DetailRow label="Coplanarity Risk" value={stats.coplanarity_risk} />
                    <DetailRow label="Avg Worst Edge Error" value={stats.avg_worst_edge_error} />
                    <DetailRow label="Avg Cluster Stress" value={stats.avg_cluster_stress} />
                    <DetailRow label="Avg Cluster RMSD" value={stats.avg_cluster_rmsd} />
                    <DetailRow label="Edges ≤ 5% Error" value={`${stats.avg_edges_5pct}%`} />
                    <DetailRow label="Edges ≤ 10% Error" value={`${stats.avg_edges_10pct}%`} />
                    <DetailRow label="Edges ≤ 20% Error" value={`${stats.avg_edges_20pct}%`} />
                    <DetailRow label="Edges > 20% Error" value={`${stats.avg_edges_over_20pct}%`} />
                </div>

                <div className="divider" />

                {/* 2. TOP SCAFFOLDS (Images only) */}
                <div className="section-container">
                    <h4 className="section-title">Top Core Scaffolds</h4>
                    <ScaffoldImages
                        scaffolds={stats.top_5_scaffolds}
                        totalCompounds={tc}
                        onTraitHover={onTraitHover}
                        selectedKeys={selectedKeys}
                        onTraitToggle={onTraitToggle}
                    />
                </div>

                <div className="divider" />

                {/* 3. DOMINANT TRAITS */}
                <div className="section-container">
                    <BarChartList label="Organisms" dbColumn="Organism(s)" items={stats.top_5_organisms} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                    <BarChartList label="NP Pathways" dbColumn="NP Pathway" items={stats.top_5_np_pathways} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                    <BarChartList label="NP Super Classes" dbColumn="NP Super Class" items={stats.top_5_np_superclasses} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                    <BarChartList label="NP Classes" dbColumn="NP Class" items={stats.top_5_np_classes} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                    <BarChartList label="Chemical Super Classes" dbColumn="Chemical Super Class" items={stats.top_5_chem_superclasses} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                    <BarChartList label="Chemical Classes" dbColumn="Chemical Class" items={stats.top_5_chem_classes} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                    <BarChartList label="Chemical Subclasses" dbColumn="Chemical Subclass" items={stats.top_5_chem_subclasses} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                    <BarChartList label="Direct Parents" dbColumn="Direct Parent Classification" items={stats.top_5_direct_parents} totalCompounds={tc} onTraitHover={onTraitHover} selectedKeys={selectedKeys} onTraitToggle={onTraitToggle} />
                </div>

                <div className="divider" />

                {/* 4. PHYSICOCHEMICAL AVERAGES */}
                <div className="section-container">
                    <h4 className="section-title">Average Physicochemical Profile</h4>
                    <DetailRow label="Total Atoms" value={stats.avg_total_atoms} std={stats.std_total_atoms} />
                    <DetailRow label="Heavy Atoms" value={stats.avg_heavy_atoms} std={stats.std_heavy_atoms} />
                    <DetailRow label="Rotatable Bonds" value={stats.avg_rotatable_bonds} std={stats.std_rotatable_bonds} />
                    <DetailRow label="Chiral Centers" value={stats.avg_chiral_centers} std={stats.std_chiral_centers} />
                    <DetailRow label="Aromatic Rings" value={stats.avg_aromatic_rings} std={stats.std_aromatic_rings} />
                    <DetailRow label="H-Bond Donors" value={stats.avg_hbd} std={stats.std_hbd} />
                    <DetailRow label="H-Bond Acceptors" value={stats.avg_hba} std={stats.std_hba} />
                    <DetailRow label="Fraction sp3 C" value={stats.avg_frac_sp3} std={stats.std_frac_sp3} />
                    <DetailRow label="AlogP" value={stats.avg_alogp} std={stats.std_alogp} />
                    <DetailRow label="QED Likeness" value={stats.avg_qed} std={stats.std_qed} />
                    <DetailRow label="Ro5 Violations" value={stats.avg_ro5} std={stats.std_ro5} />
                    <DetailRow label="TPSA (Å²)" value={stats.avg_tpsa} std={stats.std_tpsa} />
                    <DetailRow label="Formal Charge" value={stats.avg_formal_charge} std={stats.std_formal_charge} />
                </div>

            </div>
        </div>
    );
}