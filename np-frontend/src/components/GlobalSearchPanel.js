// src/components/GlobalSearchPanel.js
import React, { useState, useMemo } from 'react';

const CustomDropdown = ({ label, name, options, value = [], onChange, labelStyle, inputStyle }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const availableOptions = options.filter(opt => !value.includes(opt));

    // Filter the options based on what the user types
    const filteredOptions = availableOptions.filter(opt =>
        opt.toLowerCase().includes(searchTerm.toLowerCase())
    );
    const handleSelect = (opt) => {
        const newValue = [...value, opt];
        onChange(name, newValue);
        setSearchTerm('');
        setIsOpen(false);
    };
    const handleRemove = (optToRemove) => {
        const newValue = value.filter(opt => opt !== optToRemove);
        onChange(name, newValue);
    };

    return (
        <div style={{ position: 'relative', marginBottom: '5px' }}>
            <label style={labelStyle}>{label}</label>
            {value.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                    {value.map(opt => (
                        <div key={opt} style={{
                            backgroundColor: '#4B9CD3', color: '#111', padding: '4px 8px',
                            borderRadius: '12px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '6px',
                            fontWeight: 'bold'
                        }}>
                            {opt}
                            <span
                                style={{ cursor: 'pointer', color: '#111', padding: '0 2px' }}
                                onClick={() => handleRemove(opt)}
                                onMouseEnter={(e) => e.target.style.color = '#fff'}
                                onMouseLeave={(e) => e.target.style.color = '#111'}
                            >
                                x
                            </span>
                        </div>
                    ))}
                </div>
            )}

            <input
                type="text"
                value={searchTerm}
                autoComplete="off"
                placeholder={`Search ${label}...`}
                style={inputStyle}
                onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setIsOpen(true);
                }}
                onFocus={() => setIsOpen(true)}
                onBlur={() => setTimeout(() => setIsOpen(false), 150)}
            />
            {/* The Dropdown Menu */}
            {isOpen && filteredOptions.length > 0 && (
                <ul style={{
                    position: 'absolute', zIndex: 1001, top: '100%', left: 0, right: 0,
                    maxHeight: '180px', overflowY: 'auto', margin: 0, padding: 0,
                    backgroundColor: '#222', border: '1px solid #444', borderTop: 'none',
                    borderRadius: '0 0 4px 4px', listStyle: 'none', boxShadow: '0 4px 8px rgba(0,0,0,0.5)'
                }}>
                    {filteredOptions.slice(0, 100).map(opt => (
                        <li
                            key={opt}
                            onMouseDown={() => handleSelect(opt)}
                            style={{
                                padding: '8px', cursor: 'pointer', fontSize: '12px',
                                color: '#ccc', borderBottom: '1px solid #333'
                            }}
                            onMouseEnter={(e) => { e.target.style.backgroundColor = '#00bfff'; e.target.style.color = '#111'; }}
                            onMouseLeave={(e) => { e.target.style.backgroundColor = 'transparent'; e.target.style.color = '#ccc'; }}
                        >
                            {opt}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

export default function GlobalSearchPanel({
    onSearch,
    onClusterJump,
    onOpenSimilarityModal,
    onExportCsv,
    hasActiveSearch = false,
    isExportingCsv = false,
    bounds = {},
    isSearching = false,
    matchCount = null,
    totalCompounds = null
}) {
    const [clusterIdInput, setClusterIdInput] = useState('');

    const [filters, setFilters] = useState({
        // DATABASE QUERY
        searchTerm: '',

        // Physicochemical
        mwMin: '', mwMax: '',
        totalAtomMin: '', totalAtomMax: '',
        heavyAtomMin: '', heavyAtomMax: '',
        rotatableBondMin: '', rotatableBondMax: '',
        chiralCenterMin: '', chiralCenterMax: '',
        aromaticRingMin: '', aromaticRingMax: '',
        hbaMin: '', hbaMax: '',
        hbdMin: '', hbdMax: '',
        fracSp3Min: '', fracSp3Max: '',
        alogpMin: '', alogpMax: '',
        qedMin: '', qedMax: '',
        ro5Min: '', ro5Max: '',
        tpsaMin: '', tpsaMax: '',
        formalChargeMin: '', formalChargeMax: '',

        // Categorical / Text
        chemSuperClass: [],
        chemClass: [],
        chemSubclass: [],
        directParent: [],
        npPathway: [],
        npSuperClass: [],
        npClass: [],
        organism: []
    });

    const handleChange = (e) => {
        setFilters({ ...filters, [e.target.name]: e.target.value });
    };

    const handleArrayChange = (name, newValue) => {
        setFilters({ ...filters, [name]: newValue });
    };

    const handleApply = () => {
        const cleanFilters = {};
        Object.keys(filters).forEach(key => {
            if (Array.isArray(filters[key])) {
                if (filters[key].length > 0) cleanFilters[key] = filters[key];
            } else if (filters[key] !== '') {
                cleanFilters[key] = filters[key];
            }
        });
        if (onSearch) onSearch(cleanFilters);
    };

    const handleClusterJump = () => {
        const raw = clusterIdInput.trim();
        if (!raw) return;

        const clusterId = parseInt(raw, 10);
        if (Number.isNaN(clusterId)) return;

        if (onClusterJump) {
            onClusterJump(clusterId);
        }
    };

    const processedOptions = useMemo(() => {
        const processed = {};
        if (!bounds) return processed;
        const processList = (rawOptions) => {
            if (!rawOptions || !Array.isArray(rawOptions)) return [];
            const uniqueOptions = new Set();
            rawOptions.forEach(opt => {
                if (opt === null || opt === undefined) return;
                const strOpt = String(opt);
                strOpt.split('|').forEach(part => {
                    const cleanPart = part.trim();
                    if (cleanPart) uniqueOptions.add(cleanPart);
                });
            });
            return Array.from(uniqueOptions).sort((a, b) => a.localeCompare(b));
        };
        const catKeys = ["chemSuperClass", "chemClass", "chemSubclass", "directParent", "npPathway", "npSuperClass", "npClass", "organism"];
        catKeys.forEach(key => {
            processed[key] = processList(bounds[key]);
        });
        return processed;
    }, [bounds]);

    const handleClear = () => {
        const cleared = Object.keys(filters).reduce((acc, key) => {
            acc[key] = Array.isArray(filters[key]) ? [] : '';
            return acc;
        }, {});
        setFilters(cleared);
        if (onSearch) onSearch(null);
    };

    // --- STYLING ---
    const panelStyle = {
        position: 'absolute', top: '20px', left: '20px', width: '320px', maxHeight: 'calc(100% - 100px)',
        backgroundColor: 'rgba(17, 17, 17, 0.9)', color: '#00bfff', borderRadius: '8px',
        zIndex: 1000, border: '1px solid #333', display: 'flex', flexDirection: 'column',
        fontFamily: 'sans-serif'
    };
    const headerStyle = { margin: 0, borderBottom: '2px solid #00bfff', padding: '15px 15px 5px 15px' };
    const scrollAreaStyle = { padding: '15px', overflowY: 'auto', flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '15px' };
    const footerStyle = { padding: '15px', borderTop: '1px solid #333', display: 'flex', flexDirection: 'column', gap: '8px', backgroundColor: 'rgba(17, 17, 17, 0.95)', borderRadius: '0 0 8px 8px'};
    const sectionTitleStyle = { fontSize: '14px', borderBottom: '1px solid #333', paddingBottom: '5px', marginTop: '10px', color: '#fff' };
    const labelStyle = { fontSize: '12px', display: 'block', marginBottom: '4px', color: '#ccc' };
    const inputStyle = { width: '100%', padding: '6px', backgroundColor: '#222', border: '1px solid #444', color: 'white', borderRadius: '4px', boxSizing: 'border-box' };
    const rangeContainerStyle = { display: 'flex', gap: '10px' };

    // Helper for rendering Min/Max range inputs with dynamic placeholders
    const renderRange = (label, nameMin, nameMax, boundKey) => (
        <div>
            <label style={labelStyle}>{label}</label>
            <div style={rangeContainerStyle}>
                <input
                    type="number"
                    name={nameMin}
                    value={filters[nameMin]}
                    placeholder={bounds[`${boundKey}Min`] !== undefined ? bounds[`${boundKey}Min`] : 'Min'}
                    onChange={handleChange}
                    style={inputStyle}
                />
                <input
                    type="number"
                    name={nameMax}
                    value={filters[nameMax]}
                    placeholder={bounds[`${boundKey}Max`] !== undefined ? bounds[`${boundKey}Max`] : 'Max'}
                    onChange={handleChange}
                    style={inputStyle}
                />
            </div>
        </div>
    );

    // Helper for rendering Searchable Dropdowns with dynamic options
    const renderSearchableDropdown = (label, name) => {
        const options = processedOptions[name] || [];
        return (
            <CustomDropdown
                key={name}
                label={label}
                name={name}
                options={options}
                value={filters[name]}
                onChange={handleArrayChange}
                labelStyle={labelStyle}
                inputStyle={inputStyle}
            />
        );
    };

    return (
        <div style={panelStyle}>
            <h3 style={headerStyle}>NPCentric Global Search</h3>
            {/* DYNAMIC STATUS INDICATOR */}
            <div style={{
                padding: '15px 15px 15px 15px',
                fontSize: '14px',
                color: isSearching ? '#ffcc00' : '#aaa',
                fontStyle: 'italic',
                borderBottom: '1px solid #333'
            }}>
                {isSearching
                    ? "Loading search results. For larger queries this may take a minute, please standby..."
                    : matchCount !== null
                        ? `${matchCount.toLocaleString()} of ${totalCompounds ? totalCompounds.toLocaleString() : 'all'} compounds match search criteria`
                        : "Enter filters to search chemical space"
                }
            </div>

            {/* SCROLLABLE FORM AREA */}
            <div style={scrollAreaStyle}>

                {/* --- 1. SIMILARITY REPORTS / SPACE LAUNCHER --- */}
                <div style={{ paddingBottom: '15px', borderBottom: '1px solid #333' }}>
                    <button
                        onClick={() => onOpenSimilarityModal && onOpenSimilarityModal()}
                        style={{
                            width: '100%', padding: '10px', backgroundColor: '#00bfff', color: '#111',
                            border: 'none', borderRadius: '4px', cursor: 'pointer',
                            fontWeight: 'bold', fontSize: '12px'
                        }}
                    >
                        Similarity Report & Similarity Space
                    </button>
                </div>

                {/* --- 2. DIRECT CLUSTER SEARCH --- */}
                <div>
                    <label style={{ ...labelStyle, fontWeight: 'bold', color: '#fff' }}>
                        Cluster Search (Enter an Integer)
                    </label>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                        <input
                            type="text"
                            inputMode="numeric"
                            value={clusterIdInput}
                            onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '');
                                setClusterIdInput(val);
                            }}
                            placeholder="e.g. 1030..."
                            style={{ ...inputStyle, borderColor: '#00bfff', padding: '10px' }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleClusterJump();
                                }
                            }}
                        />
                        <button
                            onClick={handleClusterJump}
                            style={{
                                padding: '10px 16px', backgroundColor: '#00bfff', color: '#111',
                                border: 'none', borderRadius: '4px', cursor: 'pointer',
                                fontWeight: 'bold', fontSize: '12px'
                            }}
                        >
                            Go
                        </button>
                    </div>
                </div>

                {/* --- 3. DATABASE QUERY --- */}
                <div style={{ marginBottom: '5px' }}>
                    <label style={{ ...labelStyle, fontWeight: 'bold', color: '#fff' }}>
                        Database Query
                    </label>
                    <input
                        type="text"
                        name="searchTerm"
                        value={filters.searchTerm}
                        onChange={handleChange}
                        placeholder="e.g., Gatorbulin, NPC-0091326, SMILES..."
                        style={{ ...inputStyle, borderColor: '#00bfff', padding: '10px', marginTop: '4px' }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleApply();
                            }
                        }}
                    />
                </div>

                {/* --- CHEMICAL CLASSIFICATIONS --- */}
                <div style={sectionTitleStyle}>Chemical Classifications</div>
                {renderSearchableDropdown("Chemical Super Class", "chemSuperClass")}
                {renderSearchableDropdown("Chemical Class", "chemClass")}
                {renderSearchableDropdown("Chemical Subclass", "chemSubclass")}
                {renderSearchableDropdown("Direct Parent Classification", "directParent")}

                {/* --- NATURAL PRODUCT CLASSIFICATIONS --- */}
                <div style={sectionTitleStyle}>NP Classifications & Source</div>
                {renderSearchableDropdown("NP Pathway", "npPathway")}
                {renderSearchableDropdown("NP Super Class", "npSuperClass")}
                {renderSearchableDropdown("NP Class", "npClass")}
                {renderSearchableDropdown("Organism(s)", "organism")}

                {/* --- PHYSICOCHEMICAL PROPERTIES --- */}
                <div style={sectionTitleStyle}>Physicochemical Properties</div>
                {renderRange("Molecular Weight", "mwMin", "mwMax", "mw")}
                {renderRange("Total Atom Count", "totalAtomMin", "totalAtomMax", "totalAtom")}
                {renderRange("Heavy Atom Count", "heavyAtomMin", "heavyAtomMax", "heavyAtom")}
                {renderRange("Rotatable Bond Count", "rotatableBondMin", "rotatableBondMax", "rotatableBond")}
                {renderRange("Chiral Center Count", "chiralCenterMin", "chiralCenterMax", "chiralCenter")}
                {renderRange("Aromatic Ring Count", "aromaticRingMin", "aromaticRingMax", "aromaticRing")}
                {renderRange("Hydrogen Bond Acceptors", "hbaMin", "hbaMax", "hba")}
                {renderRange("Hydrogen Bond Donors", "hbdMin", "hbdMax", "hbd")}
                {renderRange("Fraction sp3 C", "fracSp3Min", "fracSp3Max", "fracSp3")}
                {renderRange("AlogP", "alogpMin", "alogpMax", "alogp")}
                {renderRange("QED Likeness", "qedMin", "qedMax", "qed")}
                {renderRange("Ro5 Violations", "ro5Min", "ro5Max", "ro5")}
                {renderRange("Topological Polar Surface Area", "tpsaMin", "tpsaMax", "tpsa")}
                {renderRange("Formal Charge", "formalChargeMin", "formalChargeMax", "formalCharge")}
            </div>

            {/* STICKY FOOTER BUTTONS */}
            <div style={footerStyle}>
                <div style={{ display: 'flex', gap: '10px' }}>
                    <button onClick={handleApply} style={{
                        flex: 1, padding: '10px', backgroundColor: '#00bfff',
                        color: '#111', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'
                    }}>
                        Apply Filters
                    </button>
                    <button onClick={handleClear} style={{
                        flex: 1, padding: '10px', backgroundColor: '#444',
                        color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer'
                    }}>
                        Clear Filters
                    </button>
                </div>

                <button
                    onClick={() => onExportCsv && onExportCsv()}
                    disabled={isExportingCsv || isSearching || (hasActiveSearch && matchCount === 0)}
                    style={{
                        width: '100%', padding: '9px', backgroundColor: '#1a2630',
                        color: '#00bfff', border: '1px solid #00bfff', borderRadius: '4px',
                        fontWeight: 'bold', fontSize: '12px',
                        cursor: (isExportingCsv || isSearching || (hasActiveSearch && matchCount === 0)) ? 'not-allowed' : 'pointer',
                        opacity: (isExportingCsv || isSearching || (hasActiveSearch && matchCount === 0)) ? 0.5 : 1
                    }}
                >
                    {isExportingCsv
                        ? "Exporting CSV..."
                        : hasActiveSearch
                            ? "Export Active Query CSV"
                            : "Export Full Database CSV"}
                </button>
            </div>
        </div>
    );
}