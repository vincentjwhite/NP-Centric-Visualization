# ============================================================
# NP HOLYGRAIL API - MINIMAL STARTER BACKEND
# ============================================================
from fastapi import FastAPI, HTTPException, Query, Response, Path, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import ORJSONResponse
from psycopg2.pool import ThreadedConnectionPool
from pydantic import BaseModel, Field
from rdkit.Chem import rdSubstructLibrary
from typing import Optional, List
from rdkit import Chem
from rdkit.Chem import inchi
from rdkit.Chem.MolStandardize import rdMolStandardize
from rdkit import RDLogger
from rdkit.Chem import AllChem
from rdkit import DataStructs

import psycopg2.extras
import orjson
import re
import time
import struct
import msgpack
import array
import os
import pickle
import bisect
import base64
import numpy as np
import csv
import uuid
import psycopg2.extensions
from fastapi.responses import FileResponse

# Similarity Report Imports
import io
from fastapi.responses import StreamingResponse
from rdkit.Chem import Draw
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, HRFlowable
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch

import h5py
import heapq
from scipy.optimize import minimize
from rdkit.Chem import Descriptors, Lipinski, Crippen, rdMolDescriptors

RDLogger.DisableLog('rdApp.*')
 
# ============================================================
# DATABASE CONFIG - EDIT THESE
# ============================================================

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "5432")) # This is the default port for postgreSQL 18, please verify your port number if adapting to your own dataset
DB_NAME = os.getenv("DB_NAME", "database_name") #set to your database name
DB_USER = os.getenv("DB_USER", "user_name") #set to your username
DB_PASSWORD = os.getenv("DB_PASSWORD", "database_password") #set to your password
 
# ============================================================
# CONNECTION POOL
# ============================================================
db_pool = ThreadedConnectionPool(
    minconn=2,
    maxconn=20,
    host=DB_HOST,
    port=DB_PORT,
    dbname=DB_NAME,
    user=DB_USER,
    password=DB_PASSWORD,
    cursor_factory=psycopg2.extras.RealDictCursor
)
 
def get_db_conn():
    return db_pool.getconn()
 
def release_db_conn(conn):
    if conn:
        db_pool.putconn(conn)
 
# ============================================================
# FASTAPI APP
# ============================================================
app = FastAPI(title="NP HolyGrail Chemical Space API")
 
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # okay for local development; tighten if using for later production!!!
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
 
@app.on_event("shutdown")
def shutdown():
    db_pool.closeall()

# ============================================================
# PRE-BAKED STATIC CACHE SERVING
# ============================================================
CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static_cache")

def serve_cached_file(request: Request, filename: str, media_type: str):
    raw_path = os.path.join(CACHE_DIR, filename)
    gz_path = raw_path + ".gz"
    accept_enc = request.headers.get("accept-encoding", "").lower()

    if "gzip" in accept_enc and os.path.exists(gz_path):
        return FileResponse(
            path=gz_path,
            media_type=media_type,
            headers={
                "Content-Encoding": "gzip",
                "Vary": "Accept-Encoding",
                "Cache-Control": "public, max-age=86400",
            },
        )
    if os.path.exists(raw_path):
        return FileResponse(
            path=raw_path,
            media_type=media_type,
            headers={"Cache-Control": "public, max-age=86400"},
        )
    return None
    
# ============================================================
# BASIC HEALTH CHECK
# ============================================================
@app.get("/health")
def health_check():
    return {"status": "ok", "message": "NP HolyGrail API is running"}
 
# ============================================================
# TEST DATABASE CONNECTION
# ============================================================
@app.get("/db-test")
def db_test():
    conn = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) AS compound_count FROM compound_master;")
        compound_count = cur.fetchone()["compound_count"]
        cur.execute("SELECT COUNT(*) AS mesh_count FROM cluster_meshes_lod;")
        mesh_count = cur.fetchone()["mesh_count"]
        cur.close()
 
        return {
            "status": "connected",
            "compound_master_rows": compound_count,
            "cluster_meshes_lod_rows": mesh_count
        }
 
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)
 
# ============================================================
# INITIAL VIEW INFORMATION
# ============================================================
@app.get("/initial-view")
def get_initial_view(request: Request):
    cached = serve_cached_file(request, "initial_view.json", "application/json")
    if cached:
        return cached
    conn = None
    
    try:
        conn = get_db_conn()
        cur = conn.cursor()
 
        # Get coordinate bounds
        cur.execute(
            """
            SELECT
                MIN(x_global) AS x_min,
                MAX(x_global) AS x_max,
                MIN(y_global) AS y_min,
                MAX(y_global) AS y_max,
                MIN(z_global) AS z_min,
                MAX(z_global) AS z_max
            FROM compound_master;
            """
        )
        bounds = cur.fetchone()
 
        # Get dataset statistics
        cur.execute(
            """
            SELECT COUNT(*) AS total_compounds
            FROM compound_master;
            """
        )

        total_compounds = cur.fetchone()["total_compounds"]
        cur.execute(
            """
            SELECT COUNT(*) AS total_clusters
            FROM cluster_meshes_lod;
            """
        )

        total_clusters = cur.fetchone()["total_clusters"]
        cur.close()
 
        return {
            "camera": {
                "position": [0, 0, 550],
                "target": [0, 0, 0]
            },
            "bounds": {
                "x_min": bounds["x_min"],
                "x_max": bounds["x_max"],
                "y_min": bounds["y_min"],
                "y_max": bounds["y_max"],
                "z_min": bounds["z_min"],
                "z_max": bounds["z_max"]
            },
            "statistics": {
                "total_compounds": total_compounds,
                "total_clusters": total_clusters
            },
            "default_radius": 50
        }
 
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)

# ============================================================
# GET COMPOUND BY INCHI QUERY PARAMETER
# ============================================================
@app.get("/compound/{np_id}")
def get_compound_by_id(np_id: str):
    conn = None

    try:
        conn = get_db_conn()
        cur = conn.cursor()
        cur.execute(
            """
            SELECT *
            FROM compound_master
            WHERE "NP Centric ID" = %s;
            """,
            (np_id,)
        )

        row = cur.fetchone()
        cur.close()

        if row is None:
            raise HTTPException(status_code=404, detail="Compound not found")
        return row
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)
 
# ============================================================
# SIMPLE 3D REGION QUERY
# ============================================================
@app.get("/region")
def get_region(
    x: float,
    y: float,
    z: float,
    radius: float = Query(20.0, gt=0),
    limit: int = Query(3000, ge=1, le=20000)
):
    conn = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()
        cur.execute(
            """
            SELECT *
            FROM compound_master
            WHERE xyz <@ cube_enlarge(cube(ARRAY[%s, %s, %s]), %s, 3)
              AND xyz <-> cube(ARRAY[%s, %s, %s]) <= %s
            LIMIT %s;
            """,
            (x, y, z, radius, x, y, z, radius, limit)
        )
        rows = cur.fetchall()
        cur.close()
        return {
            "center": {"x": x, "y": y, "z": z},
            "radius": radius,
            "limit": limit,
            "count_returned": len(rows),
            "results": rows
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)

 # ============================================================
# GET ALL COMPOUNDS IN A CLUSTER
# ============================================================
@app.get("/cluster/{cluster_id}")
def get_cluster(cluster_id: int, limit: int = Query(20000, ge=1, le=50000)):
    conn = None

    try:
        conn = get_db_conn()
        cur = conn.cursor()
        cur.execute(
            """
            SELECT *
            FROM compound_master
            WHERE "Cluster Assignment" = %s
            LIMIT %s;
            """,
            (cluster_id, limit)
        )

        rows = cur.fetchall()
        cur.close()
 
        return {
            "cluster_id": cluster_id,
            "count_returned": len(rows),
            "results": rows
        }
 
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)

# ============================================================
# GET CLUSTER STATISTICS
# ============================================================
@app.get("/cluster/{cluster_id}/stats")
def get_cluster_stats(cluster_id: int):
    conn = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()
        
        # Explicitly cast %s to integer to avoid type mismatch
        cur.execute(
            """
            SELECT *
            FROM cluster_statistics
            WHERE cluster_id = %s::integer;
            """,
            (cluster_id,)
        )
        row = cur.fetchone()
        cur.close()
        
        if not row:
            print(f"Backend Debug: Database returned None for cluster {cluster_id}")
            raise HTTPException(status_code=404, detail="Cluster statistics not found")
            
        return row

    except HTTPException:
        raise
    except Exception as e:
        print(f"Backend Debug Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)

# ============================================================
# GET ALL TIER 4 CENTROIDS (For Global 2D Point Sprites)
# ============================================================
@app.get("/tier4/centroids")
def get_all_centroids(request: Request):
    cached = serve_cached_file(request, "centroids.msgpack", "application/x-msgpack")
    if cached:
        return cached
    conn = None

    try:
        t_start = time.perf_counter()
        conn = get_db_conn()
        cur = conn.cursor()

        cur.execute("""
            SELECT cluster_id, tier_4_centroid, density
            FROM cluster_meshes_lod
            WHERE tier_4_centroid IS NOT NULL;
        """)
        rows = cur.fetchall()
        cur.close()
        results = []

        for r in rows:
            c_bytes = bytes(r["tier_4_centroid"]) if r["tier_4_centroid"] else b""
            results.append({
                "cluster_id": r["cluster_id"],
                "centroid": c_bytes,
                "density": float(r["density"]) if r["density"] is not None else 0.0
            })

        packed = msgpack.packb({"centroids": results}, use_bin_type=True)
        t_total = time.perf_counter() - t_start

        print(f"Tier 4: {len(results)} centroids fetched in {t_total * 1000:.1f}ms")
 
        return Response(content=packed, media_type="application/x-msgpack")

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)
 
# ============================================================
# GET SINGLE MESH LOD TIER (For Tier 1 Clusters)
# ============================================================
@app.get("/mesh/{cluster_id}/tier/{tier}")
def get_mesh_lod(cluster_id: int, tier: int = Path(..., ge=1, le=3)):
    conn = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()
        
        v_col = f"tier_{tier}_vertices"
        f_col = f"tier_{tier}_faces"
        n_col = f"tier_{tier}_normals"
        c_col = f"tier_{tier}_colors" 

        query = f"SELECT {v_col}, {f_col}, {n_col}, {c_col} FROM cluster_meshes_lod WHERE cluster_id = %s;"

        cur.execute(query, (cluster_id,))
        row = cur.fetchone()
        cur.close()

        if row is None:
            raise HTTPException(status_code=404, detail="Mesh not found")

        v_bytes = bytes(row[v_col]) if row[v_col] else b""
        f_bytes = bytes(row[f_col]) if row[f_col] else b""
        n_bytes = bytes(row[n_col]) if row[n_col] else b""
        c_bytes = bytes(row[c_col]) if row[c_col] else b"" 

        #pack header
        binary_header = struct.pack("<IIII", len(v_bytes), len(f_bytes), len(n_bytes), len(c_bytes))

        #combine payload
        payload = binary_header + v_bytes + f_bytes + n_bytes + c_bytes
        return Response(content=payload, media_type="application/octet-stream")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)
 
# ============================================================
# 3D REGION MESH QUERY (Defaults to Tier 2 Meshes)
# ============================================================
def pad_bytes(b: bytes) -> bytes:
    remainder = len(b) % 4
    if remainder != 0:
        b+= b'\x00' * (4 - remainder)
    return b
 
@app.get("/region-meshes-bin")
def get_region_meshes_bin(
    request: Request,
    x: float, y: float, z: float,
    radius: float = Query(20.0, gt=0),
    limit: int = Query(500, ge=1, le=500000),
    tier: int = Query(2, ge=1, le=2)
):
    is_global_load = radius >= 100000 or (x == 0 and y == 0 and z == 0 and radius > 50000)
    if is_global_load and tier == 2 and limit >= 500000:
        cached = serve_cached_file(request, "region_meshes_global_tier2.bin", "application/octet-stream")
        if cached:
            return cached
    conn = None

    try:
        t_start = time.perf_counter()
        conn = get_db_conn()
        cur = conn.cursor()
        v_col = f"tier_{tier}_vertices"
        f_col = f"tier_{tier}_faces"
        n_col = f"tier_{tier}_normals"
        c_col = f"tier_{tier}_colors"

        if radius >= 100000 or (x == 0 and y == 0 and z == 0 and radius > 50000):
            cur.execute(f"""
                SELECT cml.cluster_id, cml.{v_col}, cml.{f_col}, cml.{n_col}, cml.{c_col}
                FROM cluster_meshes_lod cml
                JOIN cluster_statistics cs ON cml.cluster_id = cs.cluster_id
                WHERE cml.{v_col} IS NOT NULL 
                  AND cs.total_compounds > 1
                LIMIT %s;
            """, (limit,))

        else:
            cur.execute(f"""
                SELECT cml.cluster_id, cml.{v_col}, cml.{f_col}, cml.{n_col}, cml.{c_col}
                FROM cluster_meshes_lod cml
                JOIN cluster_statistics cs ON cml.cluster_id = cs.cluster_id
                WHERE cml.xyz <@ cube_enlarge(cube(ARRAY[%s, %s, %s]), %s, 3)
                  AND cml.xyz <-> cube(ARRAY[%s, %s, %s]) <= %s
                  AND cs.total_compounds > 1
                ORDER BY cml.xyz <-> cube(ARRAY[%s, %s, %s]) ASC
                LIMIT %s;
            """, (x, y, z, radius, x, y, z, radius, x, y, z, limit))
 
        rows = cur.fetchall()
        cur.close()
 
        # Build a raw binary payload
        chunks = [struct.pack("<I", len(rows))] # Total mesh count header
 
        for r in rows:
            c_id = int(r["cluster_id"])
            v_bytes = pad_bytes(bytes(r[v_col]) if r[v_col] else b"")
            f_bytes = pad_bytes(bytes(r[f_col]) if r[f_col] else b"")
            n_bytes = pad_bytes(bytes(r[n_col]) if r[n_col] else b"")
            c_bytes = pad_bytes(bytes(r[c_col]) if r[c_col] else b"")
            header = struct.pack("<IIIII", c_id, len(v_bytes), len(f_bytes), len(n_bytes), len(c_bytes))
            chunks.append(header)
 
            if v_bytes: chunks.append(v_bytes)
            if f_bytes: chunks.append(f_bytes)
            if n_bytes: chunks.append(n_bytes)
            if c_bytes: chunks.append(c_bytes)
 
        payload = b"".join(chunks)
        t_total = time.perf_counter() - t_start

        print(f"Region Binary Query: {len(rows)} meshes (excluding singletons) packed in {t_total * 1000:.1f}ms")
        return Response(content=payload, media_type="application/octet-stream")
 
    except Exception as e:
        print(f"Error in /region-meshes-bin: {e}")
        raise HTTPException(status_code=500, detail=str(e))
 
    finally:
        release_db_conn(conn)
 

# ============================================================
# GLOBAL POINTS: ALL COMPOUNDS (BINARY STREAM)
# ============================================================
@app.get("/compounds/global-points-bin")
def get_global_points_bin():
    conn = None

    try:
        t_start = time.perf_counter()
        conn = get_db_conn()
        cur = conn.cursor()

        query = """
            WITH matched_compounds AS (
                SELECT x_global, y_global, z_global, "Cluster Assignment"
                FROM compound_master
                WHERE x_global IS NOT NULL
            )

            SELECT 
                mc.x_global, mc.y_global, mc.z_global,
                SUBSTRING(cml.tier_2_colors FROM 1 FOR 12) AS rgb_bytes
            FROM matched_compounds mc
            LEFT JOIN cluster_meshes_lod cml ON mc."Cluster Assignment" = cml.cluster_id;
        """
 
        cur.execute(query)
        rows = cur.fetchall()
        cur.close()
 
        # Python Pre-allocation: Bypass list append overhead
        float_arr = array.array('f')
        float_arr.extend([0.0] * (len(rows) * 6))
        idx = 0

        for row in rows:
            float_arr[idx] = row["x_global"]
            float_arr[idx+1] = row["y_global"]
            float_arr[idx+2] = row["z_global"]
            c_bytes = row["rgb_bytes"]

            if c_bytes and len(c_bytes) == 12:
                r, g, b = struct.unpack("<fff", c_bytes)
                float_arr[idx+3] = r
                float_arr[idx+4] = g
                float_arr[idx+5] = b

            else:
                float_arr[idx+3] = 0.5
                float_arr[idx+4] = 0.5
                float_arr[idx+5] = 0.5
            idx += 6
 
        payload = float_arr.tobytes()
        t_total = time.perf_counter() - t_start

        print(f"Global Points: {len(rows)} points packed in {t_total * 1000:.1f}ms")
        return Response(content=payload, media_type="application/octet-stream")
 
    except Exception as e:
        print(f"Global points error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        release_db_conn(conn)
 
# ============================================================
# SINGLETON BILLBOARDS (BINARY STREAM)
# ============================================================
@app.get("/compounds/singletons-bin")
def get_singletons_bin(request: Request):
    cached = serve_cached_file(request, "singletons.bin", "application/octet-stream")
    if cached:
        return cached
    conn = None

    try:
        t_start = time.perf_counter()
        conn = get_db_conn()
        cur = conn.cursor()
 
        query = """
            SELECT 
                cs.cluster_id,
                mc.x_global, mc.y_global, mc.z_global,
                SUBSTRING(cml.tier_2_colors FROM 1 FOR 12) AS rgb_bytes

            FROM cluster_statistics cs
            JOIN compound_master mc ON cs.cluster_id = mc."Cluster Assignment"
            LEFT JOIN cluster_meshes_lod cml ON cs.cluster_id = cml.cluster_id
            WHERE cs.total_compounds = 1
              AND mc.x_global IS NOT NULL;
        """
 
        cur.execute(query)
        rows = cur.fetchall()
        cur.close()
        chunks = []

        for row in rows:
            c_id = int(row["cluster_id"])
            x, y, z = row["x_global"], row["y_global"], row["z_global"]
            c_bytes = row["rgb_bytes"]

            if c_bytes and len(c_bytes) == 12:
                r, g, b = struct.unpack("<fff", c_bytes)
            else:
                r, g, b = 0.5, 0.5, 0.5

            chunks.append(struct.pack("<Iffffff", c_id, x, y, z, r, g, b))

        payload = b"".join(chunks)
        t_total = time.perf_counter() - t_start

        print(f"Singleton Billboards: {len(rows)} singletons packed in {t_total * 1000:.1f}ms")
        return Response(content=payload, media_type="application/octet-stream")
 
    except Exception as e:
        print(f"Singletons error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        release_db_conn(conn)
 
# ============================================================
# SEARCH FILTERS MODEL
# ============================================================
class SearchFilters(BaseModel):
    searchTerm: Optional[str] = None
    
    # Numeric Ranges
    mwMin: Optional[float] = None; mwMax: Optional[float] = None
    totalAtomMin: Optional[float] = None; totalAtomMax: Optional[float] = None
    heavyAtomMin: Optional[float] = None; heavyAtomMax: Optional[float] = None
    rotatableBondMin: Optional[float] = None; rotatableBondMax: Optional[float] = None
    chiralCenterMin: Optional[float] = None; chiralCenterMax: Optional[float] = None
    aromaticRingMin: Optional[float] = None; aromaticRingMax: Optional[float] = None
    hbaMin: Optional[float] = None; hbaMax: Optional[float] = None
    hbdMin: Optional[float] = None; hbdMax: Optional[float] = None
    fracSp3Min: Optional[float] = None; fracSp3Max: Optional[float] = None
    alogpMin: Optional[float] = None; alogpMax: Optional[float] = None
    qedMin: Optional[float] = None; qedMax: Optional[float] = None
    ro5Min: Optional[float] = None; ro5Max: Optional[float] = None
    tpsaMin: Optional[float] = None; tpsaMax: Optional[float] = None
    formalChargeMin: Optional[float] = None; formalChargeMax: Optional[float] = None
    
    # Categorical/Text
    chemSuperClass: Optional[List[str]] = None
    chemClass: Optional[List[str]] = None
    chemSubclass: Optional[List[str]] = None
    directParent: Optional[List[str]] = None
    npPathway: Optional[List[str]] = None
    npSuperClass: Optional[List[str]] = None
    npClass: Optional[List[str]] = None
    organism: Optional[List[str]] = None

# ============================================================
# GLOBAL SEARCH: GET BOUNDS
# ============================================================
@app.get("/search/bounds")
def get_search_bounds(request: Request):
    cached = serve_cached_file(request, "bounds.json", "application/json")
    if cached:
        return cached
    conn = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()
        
        # 1. Get MIN/MAX for numerics
        cur.execute("""
            SELECT 
                MIN("Molecular Weight") as mw_min, MAX("Molecular Weight") as mw_max,
                MIN("Total Atom Count") as ta_min, MAX("Total Atom Count") as ta_max,
                MIN("Heavy Atom Count") as ha_min, MAX("Heavy Atom Count") as ha_max,
                MIN("Rotatable Bond Count") as rb_min, MAX("Rotatable Bond Count") as rb_max,
                MIN("Chiral Center Count") as cc_min, MAX("Chiral Center Count") as cc_max,
                MIN("Aromatic Ring Count") as ar_min, MAX("Aromatic Ring Count") as ar_max,
                MIN("Hydrogen Bond Acceptors") as hba_min, MAX("Hydrogen Bond Acceptors") as hba_max,
                MIN("Hydrogen Bond Donors") as hbd_min, MAX("Hydrogen Bond Donors") as hbd_max,
                MIN("Fraction sp3 C") as fsp3_min, MAX("Fraction sp3 C") as fsp3_max,
                MIN("AlogP") as alogp_min, MAX("AlogP") as alogp_max,
                MIN("QED Likeness") as qed_min, MAX("QED Likeness") as qed_max,
                MIN("Ro5 Violations") as ro5_min, MAX("Ro5 Violations") as ro5_max,
                MIN("Topological Polar Surface Area") as tpsa_min, MAX("Topological Polar Surface Area") as tpsa_max,
                MIN("Formal Charge") as fc_min, MAX("Formal Charge") as fc_max
            FROM compound_master;
        """)
        num_result = cur.fetchone()

        # 2. Get DISTINCT values for dropdowns using PostgreSQL ARRAY aggregation
        cur.execute("""
            SELECT 
                ARRAY(SELECT DISTINCT "Chemical Super Class" FROM compound_master WHERE "Chemical Super Class" IS NOT NULL) as chem_super,
                ARRAY(SELECT DISTINCT "Chemical Class" FROM compound_master WHERE "Chemical Class" IS NOT NULL) as chem_class,
                ARRAY(SELECT DISTINCT "Chemical Subclass" FROM compound_master WHERE "Chemical Subclass" IS NOT NULL) as chem_sub,
                ARRAY(SELECT DISTINCT "Direct Parent Classification" FROM compound_master WHERE "Direct Parent Classification" IS NOT NULL) as direct_parent,
                ARRAY(SELECT DISTINCT "NP Pathway" FROM compound_master WHERE "NP Pathway" IS NOT NULL) as np_pathway,
                ARRAY(SELECT DISTINCT "NP Super Class" FROM compound_master WHERE "NP Super Class" IS NOT NULL) as np_super,
                ARRAY(SELECT DISTINCT "NP Class" FROM compound_master WHERE "NP Class" IS NOT NULL) as np_class,
                ARRAY(SELECT DISTINCT "Organism(s)" FROM compound_master WHERE "Organism(s)" IS NOT NULL) as organism;
        """)
        cat_result = cur.fetchone()
        cur.close()

        # Safe rounding helper function
        def safe_round(val, decimals=2):
            return round(val, decimals) if val is not None else None

        return {
            "mwMin": safe_round(num_result['mw_min']), "mwMax": safe_round(num_result['mw_max']),
            "totalAtomMin": num_result['ta_min'], "totalAtomMax": num_result['ta_max'],
            "heavyAtomMin": num_result['ha_min'], "heavyAtomMax": num_result['ha_max'],
            "rotatableBondMin": num_result['rb_min'], "rotatableBondMax": num_result['rb_max'],
            "chiralCenterMin": num_result['cc_min'], "chiralCenterMax": num_result['cc_max'],
            "aromaticRingMin": num_result['ar_min'], "aromaticRingMax": num_result['ar_max'],
            "hbaMin": num_result['hba_min'], "hbaMax": num_result['hba_max'],
            "hbdMin": num_result['hbd_min'], "hbdMax": num_result['hbd_max'],
            "fracSp3Min": safe_round(num_result['fsp3_min']), "fracSp3Max": safe_round(num_result['fsp3_max']),
            "alogpMin": safe_round(num_result['alogp_min']), "alogpMax": safe_round(num_result['alogp_max']),
            "qedMin": safe_round(num_result['qed_min']), "qedMax": safe_round(num_result['qed_max']),
            "ro5Min": num_result['ro5_min'], "ro5Max": num_result['ro5_max'],
            "tpsaMin": safe_round(num_result['tpsa_min']), "tpsaMax": safe_round(num_result['tpsa_max']),
            "formalChargeMin": num_result['fc_min'], "formalChargeMax": num_result['fc_max'],
            
            "chemSuperClass": cat_result['chem_super'],
            "chemClass": cat_result['chem_class'],
            "chemSubclass": cat_result['chem_sub'],
            "directParent": cat_result['direct_parent'],
            "npPathway": cat_result['np_pathway'],
            "npSuperClass": cat_result['np_super'],
            "npClass": cat_result['np_class'],
            "organism": cat_result['organism']
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)

# ============================================================
# GLOBAL SEARCH: EXECUTE SEARCH (RETURNS BINARY XYZ COORDINATES)
# ============================================================
def build_search_where_clause(filters: SearchFilters):
    conditions = []
    params = {}

    if filters.searchTerm:
        term = filters.searchTerm.strip()
        cid_match = re.fullmatch(r"(?:CID[\s:-]*)?(\d+)", term, re.IGNORECASE)

        if term.upper().startswith("NPC-"):
            conditions.append('"NP Centric ID" = %(npcId)s')
            params["npcId"] = term.upper()

        elif re.fullmatch(r"CHEMBL\d+", term, re.IGNORECASE):
            conditions.append('"ChEMBL ID" ~* %(chemblRegex)s')
            params["chemblRegex"] = rf"(^|[|, ]){re.escape(term.upper())}($|[|, ])"

        elif re.fullmatch(r"CNP\d+(?:\.\d+)?", term, re.IGNORECASE):
            conditions.append('"COCONUT ID" ~* %(coconutRegex)s')
            params["coconutRegex"] = rf"(^|[|, ]){re.escape(term.upper())}($|[|, ])"

        elif cid_match:
            cid_digits = cid_match.group(1)
            conditions.append('"PubChem ID" ~* %(pubchemRegex)s')
            params["pubchemRegex"] = rf"(^|[|, ])(CID[ :-]*)?{cid_digits}($|[|, ])"

        elif re.fullmatch(r"[A-Z]{14}-[A-Z]{10}-[A-Z]", term, re.IGNORECASE):
            conditions.append('("Fixed-H InChI Key" = %(inchiKey)s OR "Standard InChI Key" = %(inchiKey)s)')
            params["inchiKey"] = term.upper()

        else:
            chem_reps = standardize_query_structure(term)
            if chem_reps:
                if chem_reps["is_std_inchi"]:
                    conditions.append('("Standard InChI" = %(stdInchi)s OR "Fixed-H InChI" = %(fixedInchi)s)')
                    params["stdInchi"] = chem_reps["std_inchi"]
                    params["fixedInchi"] = chem_reps["fixed_inchi"]
                else:
                    conditions.append('("Fixed-H InChI" = %(fixedInchi)s OR "Standard Isomeric SMILES" = %(stdSmiles)s)')
                    params["fixedInchi"] = chem_reps["fixed_inchi"]
                    params["stdSmiles"] = chem_reps["std_smiles"]
            else:
                conditions.append('"Name" ILIKE %(nameTerm)s')
                params["nameTerm"] = f"%{term}%"

    field_mapping = {
        "mw": '"Molecular Weight"', "totalAtom": '"Total Atom Count"', "heavyAtom": '"Heavy Atom Count"',
        "rotatableBond": '"Rotatable Bond Count"', "chiralCenter": '"Chiral Center Count"',
        "aromaticRing": '"Aromatic Ring Count"', "hba": '"Hydrogen Bond Acceptors"',
        "hbd": '"Hydrogen Bond Donors"', "fracSp3": '"Fraction sp3 C"', "alogp": '"AlogP"',
        "qed": '"QED Likeness"', "ro5": '"Ro5 Violations"', "tpsa": '"Topological Polar Surface Area"',
        "formalCharge": '"Formal Charge"'
    }

    for prefix, col_name in field_mapping.items():
        min_val = getattr(filters, f"{prefix}Min")
        max_val = getattr(filters, f"{prefix}Max")
        if min_val is not None:
            conditions.append(f"{col_name} >= %({prefix}Min)s")
            params[f"{prefix}Min"] = float(min_val)
        if max_val is not None:
            conditions.append(f"{col_name} <= %({prefix}Max)s")
            params[f"{prefix}Max"] = float(max_val)

    categorical_mapping = {
        "chemSuperClass": '"Chemical Super Class"',
        "chemClass": '"Chemical Class"',
        "chemSubclass": '"Chemical Subclass"',
        "directParent": '"Direct Parent Classification"',
        "npPathway": '"NP Pathway"',
        "npSuperClass": '"NP Super Class"',
        "npClass": '"NP Class"',
        "organism": '"Organism(s)"'
    }

    for prop, col_name in categorical_mapping.items():
        val_list = getattr(filters, prop)
        if val_list and isinstance(val_list, list) and len(val_list) > 0:
            param_key = f"{prop}_array"
            conditions.append(f"{col_name} = ANY(%({param_key})s)")
            params[param_key] = val_list

    return conditions, params


@app.post("/search/clusters")
def search_clusters(filters: SearchFilters):
    conn = None
    try:
        conditions, params = build_search_where_clause(filters)

        if not conditions:
            return Response(content=b"", media_type="application/octet-stream")
        where_clause = " AND ".join(conditions)

        query = f"""
            WITH matched_compounds AS (
                SELECT x_global, y_global, z_global, "Cluster Assignment"
                FROM compound_master
                WHERE {where_clause}
                  AND x_global IS NOT NULL
            )
            SELECT
                mc.x_global, mc.y_global, mc.z_global,
                SUBSTRING(cml.tier_2_colors FROM 1 FOR 12) AS rgb_bytes
            FROM matched_compounds mc
            LEFT JOIN cluster_meshes_lod cml ON mc."Cluster Assignment" = cml.cluster_id;
        """

        conn = get_db_conn()
        cur = conn.cursor()
        cur.execute(query, params)
        rows = cur.fetchall()
        cur.close()

        float_arr = array.array('f')
        float_arr.extend([0.0] * (len(rows) * 6))
        idx = 0

        for row in rows:
            float_arr[idx] = row["x_global"]
            float_arr[idx + 1] = row["y_global"]
            float_arr[idx + 2] = row["z_global"]
            c_bytes = row["rgb_bytes"]

            if c_bytes and len(c_bytes) == 12:
                r, g, b = struct.unpack("<fff", c_bytes)
                float_arr[idx + 3] = r
                float_arr[idx + 4] = g
                float_arr[idx + 5] = b
            else:
                float_arr[idx + 3] = 0.5
                float_arr[idx + 4] = 0.5
                float_arr[idx + 5] = 0.5

            idx += 6

        return Response(content=float_arr.tobytes(), media_type="application/octet-stream")

    except Exception as e:
        print(f"Search error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        release_db_conn(conn)

# ============================================================
# SINGLE SEARCH & EPHEMERAL QUERY STANDARDIZATION
# ============================================================
def standardize_mol(mol: Chem.Mol) -> Chem.Mol:
    """
    Applies strict CURgATOR RDKit standardization pipeline to a molecule.
    Ensures query molecules mathematically align with the database.
    """
    if mol is None:
        return None
    try:
        Chem.SanitizeMol(mol)

        LFC = rdMolStandardize.LargestFragmentChooser()
        normalizer = rdMolStandardize.Normalizer()
        neutralizer = rdMolStandardize.Uncharger()

        mol = LFC.choose(mol)
        mol = normalizer.normalize(mol)
        mol = neutralizer.uncharge(mol)

        Chem.SanitizeMol(mol)
        return mol

    except Exception:
        return None


def standardize_query_structure(input_str: str) -> Optional[dict]:
    """
    Mirrors CURgATOR standardization + mol_to_representations for on-the-fly
    single compound queries. Returns Standard Isomeric SMILES, Standard InChI,
    and Fixed-H InChI, along with whether the raw input was a Standard InChI (1S/).
    """
    is_std_inchi = input_str.startswith("InChI=1S/")
    if input_str.startswith("InChI="):
        mol = Chem.inchi.MolFromInchi(input_str)
    else:
        mol = Chem.MolFromSmiles(input_str)

    mol = standardize_mol(mol)
    if mol is None:
        return None

    try:
        std_smiles = Chem.MolToSmiles(mol, canonical=True, isomericSmiles=True)
        std_inchi = inchi.MolToInchi(mol)
        fixed_inchi = inchi.MolToInchi(mol, options="-FixedH")

        if not fixed_inchi and not std_inchi:
            return None

        return {
            "std_smiles": std_smiles,
            "std_inchi": std_inchi,
            "fixed_inchi": fixed_inchi,
            "is_std_inchi": is_std_inchi,
        }
    except Exception:
        return None


# ============================================================
# CUSTOM EPHEMERAL QUERY LOGIC (NOVEL COMPOUNDS & FRAGMENTS)
# ============================================================
H5_PATH = r"path\to\fp_filtered.h5"
SUBSTRUCT_LIB_PATH = r"path\to\substruct_lib.pkl"

SUBSTRUCT_LIB = None
SUBSTRUCT_NPC_IDS = []
SUBSTRUCT_HEAVY_ATOMS = []

@app.on_event("startup")
def load_substruct_library():
    global SUBSTRUCT_LIB, SUBSTRUCT_NPC_IDS, SUBSTRUCT_HEAVY_ATOMS
    if os.path.exists(SUBSTRUCT_LIB_PATH):
        t0 = time.perf_counter()
        with open(SUBSTRUCT_LIB_PATH, "rb") as f:
            SUBSTRUCT_LIB = pickle.load(f)
            SUBSTRUCT_NPC_IDS = pickle.load(f)
            SUBSTRUCT_HEAVY_ATOMS = pickle.load(f)
        print(f"Loaded SubstructLibrary: {len(SUBSTRUCT_NPC_IDS):,} compounds in {time.perf_counter() - t0:.2f}s")
    else:
        print(f"WARNING: SubstructLibrary not found at {SUBSTRUCT_LIB_PATH}. Run build_substruct_library.py to enable full-DB fragment search.")

def compute_mol_descriptors(mol: Chem.Mol) -> dict:
    """Calculates all 14 physicochemical descriptors in-memory mirroring CURgATOR featurize_rdkit."""
    mol_H = Chem.AddHs(mol)
    
    mw = Descriptors.MolWt(mol)
    ta = mol_H.GetNumAtoms()
    ha = rdMolDescriptors.CalcNumHeavyAtoms(mol)
    rb = rdMolDescriptors.CalcNumRotatableBonds(mol)
    cc = len(Chem.FindMolChiralCenters(mol, includeUnassigned=True))
    ar = rdMolDescriptors.CalcNumAromaticRings(mol)
    hba = rdMolDescriptors.CalcNumHBA(mol)
    hbd = rdMolDescriptors.CalcNumHBD(mol)
    fsp3 = rdMolDescriptors.CalcFractionCSP3(mol)
    alogp = Crippen.MolLogP(mol)
    tpsa = rdMolDescriptors.CalcTPSA(mol)
    fc = Chem.GetFormalCharge(mol)

    total_centers = rdMolDescriptors.CalcNumAtomStereoCenters(mol)
    defined_centers = len(Chem.FindMolChiralCenters(mol, includeUnassigned=False))
    if total_centers == 0:
        stereo_flag = 0
    elif defined_centers < total_centers:
        stereo_flag = 1
    else:
        stereo_flag = 2
    
    try:
        from rdkit.Chem import QED
        qed = QED.qed(mol)
    except Exception:
        qed = 0.5
        
    ro5 = 0
    if mw > 500: ro5 += 1
    if alogp > 5: ro5 += 1
    if hbd > 5: ro5 += 1
    if hba > 10: ro5 += 1
    
    scaffold = ""
    if ha > 0:
        try:
            from rdkit.Chem.Scaffolds import MurckoScaffold
            scaffold = Chem.MolToSmiles(MurckoScaffold.GetScaffoldForMol(mol), canonical=True, isomericSmiles=True)
        except Exception:
            pass

    return {
        "Molecular Formula": rdMolDescriptors.CalcMolFormula(mol),
        "Molecular Weight": mw,
        "Total Atom Count": ta,
        "Heavy Atom Count": ha,
        "Rotatable Bond Count": rb,
        "Chiral Center Count": cc,
        "Aromatic Ring Count": ar,
        "Hydrogen Bond Acceptors": hba,
        "Hydrogen Bond Donors": hbd,
        "Fraction sp3 C": fsp3,
        "AlogP": alogp,
        "Topological Polar Surface Area": tpsa,
        "Formal Charge": fc,
        "QED Likeness": qed,
        "Ro5 Violations": ro5,
        "Stereochemistry Flag": stereo_flag,
        "Murcko Scaffold": scaffold
    }


def mol_to_numpy_fp(mol: Chem.Mol, n_bits: int = 2048) -> np.ndarray:
    """Generates 2048-bit chiral ECFP4 fingerprint as a NumPy uint8 array."""
    fp = AllChem.GetMorganFingerprintAsBitVect(mol, radius=2, nBits=n_bits, useChirality=True)
    arr = np.zeros(n_bits, dtype=np.uint8)
    DataStructs.ConvertToNumpyArray(fp, arr)
    return arr


def scan_h5_top_neighbors(
    query_arr: np.ndarray,
    h5_filepath: str = H5_PATH,
    top_k: int = 50,
    exclude_inchi: Optional[str] = None
):
    """
    Scans ecfp4_binary_filtered.h5 sequentially using vectorized NumPy bitwise operations.
    Maintains a bounded max-heap of the top_k minimum distances, optionally excluding self.
    """
    if not os.path.exists(h5_filepath):
        raise FileNotFoundError(f"HDF5 file not found at: {h5_filepath}")

    heap = []
    chunk_size = 50000
    exclude_clean = exclude_inchi.strip() if exclude_inchi else None

    query_on_bits = np.sum(query_arr)

    with h5py.File(h5_filepath, "r") as h5f:
        dset_fps = h5f["fingerprints"]
        dset_inchis = h5f["inchi"]
        total_rows = dset_fps.shape[0]

        for offset in range(0, total_rows, chunk_size):
            end = min(offset + chunk_size, total_rows)

            chunk_fps = dset_fps[offset:end]
            chunk_inchis = dset_inchis[offset:end]

            intersection = np.sum(np.bitwise_and(query_arr, chunk_fps), axis=1)
            target_on_bits = np.sum(chunk_fps, axis=1)
            union = query_on_bits + target_on_bits - intersection

            union[union == 0] = 1
            similarities = intersection / union
            distances = 1.0 - similarities

            for i in range(len(distances)):
                dist = float(distances[i])
                if len(heap) >= top_k and -dist <= heap[0][0]:
                    continue

                inchi_str = chunk_inchis[i].decode("utf-8") if isinstance(chunk_inchis[i], bytes) else str(chunk_inchis[i])
                if exclude_clean and inchi_str == exclude_clean:
                    continue

                if len(heap) < top_k:
                    heapq.heappush(heap, (-dist, inchi_str))
                else:
                    heapq.heapreplace(heap, (-dist, inchi_str))

    sorted_results = sorted([(-neg_d, inchi_str) for neg_d, inchi_str in heap], key=lambda x: x[0])
    ordered_distances = [str(round(d, 4)) for d, _ in sorted_results]
    ordered_inchis = [inchi_str for _, inchi_str in sorted_results]

    return ordered_inchis, ordered_distances

def triangulate_projected_coords(anchors: list, distances: list) -> tuple:
    """
    Calculates projected global (x, y, z) via Scaled Multilateration.
    Target distance = tanimoto_distance * 100.
    """
    pts = []
    r_targets = []
    
    for row, dist_str in zip(anchors[:5], distances[:5]):
        if row.get("x_global") is not None and row.get("y_global") is not None and row.get("z_global") is not None:
            pts.append(np.array([float(row["x_global"]), float(row["y_global"]), float(row["z_global"])]))
            r_targets.append(float(dist_str) * 100.0)

    if len(pts) < 3:
        return (0.00, 0.00, 0.00)

    pts = np.array(pts)
    r_targets = np.array(r_targets)
    
    # Inverse-distance weighted centroid initialization
    weights = 1.0 / (r_targets + 1e-4)
    x0 = np.sum(pts * weights[:, np.newaxis], axis=0) / np.sum(weights)

    def loss(pos):
        dists = np.linalg.norm(pts - pos, axis=1)
        return np.sum((dists - r_targets) ** 2)

    res = minimize(loss, x0, method="Nelder-Mead", options={"maxiter": 200})
    final_pos = res.x if res.success else x0
    return (round(float(final_pos[0]), 2), round(float(final_pos[1]), 2), round(float(final_pos[2]), 2))

def execute_substructure_screen(frag_mol: Chem.Mol, db_cursor, max_matches: int = 50):
    """
    Full-database substructure screen via pre-built RDKit SubstructLibrary (sorted by
    Heavy Atom Count ASC). Ranks matches descending by heavy-atom coverage percentage
    and fetches full metadata from PostgreSQL only for the top matches.
    """
    if SUBSTRUCT_LIB is None or not SUBSTRUCT_NPC_IDS:
        raise HTTPException(
            status_code=503,
            detail="Full-database fragment index is not loaded. Run build_substruct_library.py and restart the API."
        )

    frag_ha = frag_mol.GetNumHeavyAtoms()
    start_idx = bisect.bisect_left(SUBSTRUCT_HEAVY_ATOMS, frag_ha)
    total_n = len(SUBSTRUCT_NPC_IDS)

    if start_idx >= total_n:
        return [], []

    window_size = 100000
    candidate_indices = []
    for w_start in range(start_idx, total_n, window_size):
        w_end = min(w_start + window_size, total_n)
        hits = SUBSTRUCT_LIB.GetMatches(
            frag_mol,
            w_start,
            w_end,
            True,     # recursionPossible
            False,    # useChirality
            False,    # useQueryQueryMatches
            -1,       # numThreads (all CPU cores)
            1000000   # maxResults
        )
        if hits:
            candidate_indices.extend(hits)
        if len(candidate_indices) >= 5000:
            break

    if not candidate_indices:
        return [], []

    candidate_indices.sort()
    candidate_indices = candidate_indices[:5000]

    scored = []
    for idx in candidate_indices:
        t_mol = SUBSTRUCT_LIB.GetMol(idx)
        if not t_mol:
            continue
        matches = t_mol.GetSubstructMatches(frag_mol)
        if not matches:
            continue

        matched_atoms = set()
        for m in matches:
            matched_atoms.update(m)

        total_ha = t_mol.GetNumHeavyAtoms()
        coverage = (len(matched_atoms) / float(total_ha)) if total_ha > 0 else 0.0
        scored.append((coverage, SUBSTRUCT_NPC_IDS[idx]))

    if not scored:
        return [], []

    scored.sort(key=lambda x: x[0], reverse=True)
    top_scored = scored[:max_matches]
    top_ids = [npc_id for _, npc_id in top_scored]

    db_cursor.execute("""
        SELECT "NP Centric ID", "Cluster Assignment", "Molecular Weight", "AlogP",
               "Topological Polar Surface Area", "Hydrogen Bond Donors", "Hydrogen Bond Acceptors",
               "Fraction sp3 C", "Rotatable Bond Count", "QED Likeness", "Chemical Class",
               "Molecular Formula", "NP Pathway", "Organism(s)", "Total Atom Count",
               "Heavy Atom Count", "Chiral Center Count", "Aromatic Ring Count",
               "Formal Charge", "Ro5 Violations", "Name", "Murcko Scaffold",
               "NP Super Class", "NP Class", "Chemical Super Class",
               "Chemical Subclass", "Direct Parent Classification",
               "Standard Isomeric SMILES",
               x_global, y_global, z_global
        FROM compound_master
        WHERE "NP Centric ID" = ANY(%s);
    """, (top_ids,))

    rows_by_id = {row["NP Centric ID"]: row for row in db_cursor.fetchall()}

    ordered_neighbors = []
    coverage_percentages = []
    for cov, npc_id in top_scored:
        row = rows_by_id.get(npc_id)
        if row:
            ordered_neighbors.append(row)
            coverage_percentages.append(f"{cov * 100:.1f}%")

    return ordered_neighbors, coverage_percentages


class UserReportQuery(BaseModel):
    query_structure: str
    mode: str = "compound"
    top_k: int = Field(50, ge=10, le=100)


@app.post("/compound/custom-report.pdf")
def generate_custom_ephemeral_report(body: UserReportQuery):
    raw_input = body.query_structure.strip()
    mode = body.mode.lower().strip()
    top_k = body.top_k

    # 1. Initial Parse
    raw_mol = Chem.MolFromInchi(raw_input) if raw_input.startswith("InChI=") else Chem.MolFromSmiles(raw_input)
    if not raw_mol:
        raise HTTPException(status_code=400, detail="Could not parse SMILES or InChI input.")

    # 2. Strict CURgATOR Standardization
    mol = standardize_mol(raw_mol)
    if not mol:
        raise HTTPException(status_code=400, detail="Molecule failed standardization (e.g. invalid valence or disconnected non-standard salts).")

    # 3. Structural Complexity Filter
    heavy_atoms = rdMolDescriptors.CalcNumHeavyAtoms(mol)
    has_carbon = any(atom.GetAtomicNum() == 6 for atom in mol.GetAtoms())

    if heavy_atoms <= 3 or not has_carbon:
        raise HTTPException(status_code=400, detail="Compound complexity too low. Minimum of 4 heavy atoms (at least 1 carbon) required.")

    # 4. Generate Descriptors & PDF Data
    target_descriptors = compute_mol_descriptors(mol)
    target_descriptors["Standard Isomeric SMILES"] = Chem.MolToSmiles(mol, canonical=True, isomericSmiles=True)
    target_descriptors["NP Centric ID"] = "USER-DEFINED COMPOUND" if mode == "compound" else "USER-DEFINED FRAGMENT"
    target_descriptors["Cluster Assignment"] = "UNASSIGNED"
    target_descriptors["x_local"] = "N/A (Novel Compound)" if mode == "compound" else "N/A (Fragment Query)"
    target_descriptors["y_local"] = ""
    target_descriptors["z_local"] = ""

    conn = None
    cur = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()

        if mode == "compound":
            # 5. Generate Vectorized Fingerprint and Scan H5
            query_arr = mol_to_numpy_fp(mol)
            neighbor_inchis, neighbor_distances = scan_h5_top_neighbors(query_arr, h5_filepath=H5_PATH, top_k=top_k)

            if not neighbor_inchis:
                raise HTTPException(status_code=404, detail="No neighbors found in binary space.")

            # 6. Database Lookup by InChI
            cur.execute("""
                SELECT "NP Centric ID", "Cluster Assignment", "Molecular Weight", "AlogP",
                       "Topological Polar Surface Area", "Hydrogen Bond Donors", "Hydrogen Bond Acceptors",
                       "Fraction sp3 C", "Rotatable Bond Count", "QED Likeness", "Chemical Class",
                       "Molecular Formula", "NP Pathway", "Organism(s)", "Total Atom Count",
                       "Heavy Atom Count", "Chiral Center Count", "Aromatic Ring Count",
                       "Formal Charge", "Ro5 Violations", "Name", "Murcko Scaffold",
                       "NP Super Class", "NP Class", "Chemical Super Class",
                       "Chemical Subclass", "Direct Parent Classification",
                       "Fixed-H InChI",
                       x_global, y_global, z_global
                FROM compound_master
                WHERE "Fixed-H InChI" = ANY(%s);
            """, (neighbor_inchis,))

            fetched = cur.fetchall()
            rows_by_inchi = {r["Fixed-H InChI"]: r for r in fetched if r.get("Fixed-H InChI")}

            ordered_neighbors = []
            for inchi_str in neighbor_inchis:
                row = rows_by_inchi.get(inchi_str) or {"NP Centric ID": "UNKNOWN"}
                ordered_neighbors.append(row)

            # 7. Triangulate and Render
            proj_x, proj_y, proj_z = triangulate_projected_coords(ordered_neighbors, neighbor_distances)
            target_descriptors["x_global"] = f"{proj_x}"
            target_descriptors["y_global"] = f"{proj_y}"
            target_descriptors["z_global"] = f"{proj_z}"

            pdf_buffer = build_pdf_report(target_descriptors, ordered_neighbors, neighbor_distances, mode="compound")
            filename = f"Novel_Compound_KNN{len(ordered_neighbors)}_Report.pdf"

        elif mode == "fragment":
            ordered_neighbors, coverages = execute_substructure_screen(mol, cur, max_matches=50)
            if not ordered_neighbors:
                raise HTTPException(status_code=404, detail="No NPC compounds found containing this fragment.")

            target_descriptors["x_global"] = "N/A (Fragment Query)"
            target_descriptors["y_global"] = ""
            target_descriptors["z_global"] = ""

            pdf_buffer = build_pdf_report(target_descriptors, ordered_neighbors, coverages, mode="fragment")
            filename = "Fragment_Substructure_Coverage_Report.pdf"

        else:
            raise HTTPException(status_code=400, detail="Mode must be either 'compound' or 'fragment'.")

        return StreamingResponse(
            pdf_buffer,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"',
                "Access-Control-Expose-Headers": "Content-Disposition"
            }
        )

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error executing custom similarity report: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if cur:
            cur.close()
        if conn:
            release_db_conn(conn)

def pack_similarity_points_b64(ordered_neighbors: list, db_cursor) -> str:
    """
    Packs matched compounds into the exact stride-6 Float32 binary layout
    (x, y, z, r, g, b) used by GlobalSearchPoints, encoded as base64.
    """
    valid_rows = [
        r for r in ordered_neighbors
        if r.get("x_global") is not None
        and r.get("y_global") is not None
        and r.get("z_global") is not None
    ]
    if not valid_rows:
        return ""

    cluster_ids = list({
        r["Cluster Assignment"]
        for r in valid_rows
        if r.get("Cluster Assignment") is not None
    })

    color_map = {}
    if cluster_ids:
        db_cursor.execute("""
            SELECT cluster_id, SUBSTRING(tier_2_colors FROM 1 FOR 12) AS rgb_bytes
            FROM cluster_meshes_lod
            WHERE cluster_id = ANY(%s);
        """, (cluster_ids,))
        for c_row in db_cursor.fetchall():
            c_bytes = c_row.get("rgb_bytes")
            if c_bytes and len(c_bytes) == 12:
                color_map[c_row["cluster_id"]] = struct.unpack("<fff", c_bytes)

    float_arr = array.array('f')
    float_arr.extend([0.0] * (len(valid_rows) * 6))
    idx = 0

    for row in valid_rows:
        float_arr[idx]     = float(row["x_global"])
        float_arr[idx + 1] = float(row["y_global"])
        float_arr[idx + 2] = float(row["z_global"])

        rgb = color_map.get(row.get("Cluster Assignment"), (0.5, 0.5, 0.5))
        float_arr[idx + 3] = rgb[0]
        float_arr[idx + 4] = rgb[1]
        float_arr[idx + 5] = rgb[2]
        idx += 6

    return base64.b64encode(float_arr.tobytes()).decode("ascii")


class SimilaritySpaceQuery(BaseModel):
    query_structure: str
    mode: str = "compound"
    top_k: int = Field(50, ge=10, le=100)
    include_pdf: bool = True

@app.post("/compound/custom-similarity-space")
def generate_custom_similarity_space(body: SimilaritySpaceQuery):
    raw_input = body.query_structure.strip()
    mode = body.mode.lower().strip()
    top_k = body.top_k

    # 1. Initial Parse
    raw_mol = Chem.MolFromInchi(raw_input) if raw_input.startswith("InChI=") else Chem.MolFromSmiles(raw_input)
    if not raw_mol:
        raise HTTPException(status_code=400, detail="Could not parse SMILES or InChI input.")

    # 2. Strict CURgATOR Standardization
    mol = standardize_mol(raw_mol)
    if not mol:
        raise HTTPException(status_code=400, detail="Molecule failed standardization (e.g. invalid valence or disconnected non-standard salts).")

    # 3. Structural Complexity Filter
    heavy_atoms = rdMolDescriptors.CalcNumHeavyAtoms(mol)
    has_carbon = any(atom.GetAtomicNum() == 6 for atom in mol.GetAtoms())
    if heavy_atoms <= 3 or not has_carbon:
        raise HTTPException(status_code=400, detail="Compound complexity too low. Minimum of 4 heavy atoms (at least 1 carbon) required.")

    target_descriptors = compute_mol_descriptors(mol)
    target_descriptors["Standard Isomeric SMILES"] = Chem.MolToSmiles(mol, canonical=True, isomericSmiles=True)
    target_descriptors["NP Centric ID"] = "USER-DEFINED COMPOUND" if mode == "compound" else "USER-DEFINED FRAGMENT"
    target_descriptors["Cluster Assignment"] = "UNASSIGNED"
    target_descriptors["x_local"] = "N/A (Novel Compound)" if mode == "compound" else "N/A (Fragment Query)"
    target_descriptors["y_local"] = ""
    target_descriptors["z_local"] = ""

    conn = None
    cur = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()

        projected_coord = None
        pdf_b64 = None
        pdf_filename = None

        if mode == "compound":
            query_arr = mol_to_numpy_fp(mol)
            neighbor_inchis, neighbor_distances = scan_h5_top_neighbors(query_arr, h5_filepath=H5_PATH, top_k=top_k)

            if not neighbor_inchis:
                raise HTTPException(status_code=404, detail="No neighbors found in binary space.")

            cur.execute("""
                SELECT "NP Centric ID", "Cluster Assignment", "Molecular Weight", "AlogP",
                       "Topological Polar Surface Area", "Hydrogen Bond Donors", "Hydrogen Bond Acceptors",
                       "Fraction sp3 C", "Rotatable Bond Count", "QED Likeness", "Chemical Class",
                       "Molecular Formula", "NP Pathway", "Organism(s)", "Total Atom Count",
                       "Heavy Atom Count", "Chiral Center Count", "Aromatic Ring Count",
                       "Formal Charge", "Ro5 Violations", "Name", "Murcko Scaffold",
                       "NP Super Class", "NP Class", "Chemical Super Class",
                       "Chemical Subclass", "Direct Parent Classification",
                       "Fixed-H InChI",
                       x_global, y_global, z_global
                FROM compound_master
                WHERE "Fixed-H InChI" = ANY(%s);
            """, (neighbor_inchis,))

            fetched = cur.fetchall()
            rows_by_inchi = {r["Fixed-H InChI"]: r for r in fetched if r.get("Fixed-H InChI")}
            ordered_neighbors = [rows_by_inchi.get(inc, {"NP Centric ID": "UNKNOWN"}) for inc in neighbor_inchis]

            proj_x, proj_y, proj_z = triangulate_projected_coords(ordered_neighbors, neighbor_distances)
            projected_coord = {"x": proj_x, "y": proj_y, "z": proj_z}
            target_descriptors["x_global"] = f"{proj_x}"
            target_descriptors["y_global"] = f"{proj_y}"
            target_descriptors["z_global"] = f"{proj_z}"

            points_b64 = pack_similarity_points_b64(ordered_neighbors, cur)

            if body.include_pdf:
                pdf_buffer = build_pdf_report(target_descriptors, ordered_neighbors, neighbor_distances, mode="compound")
                pdf_b64 = base64.b64encode(pdf_buffer.getvalue()).decode("ascii")
                pdf_filename = f"Novel_Compound_KNN{len(ordered_neighbors)}_Report.pdf"

        elif mode == "fragment":
            ordered_neighbors, coverages = execute_substructure_screen(mol, cur, max_matches=50)
            if not ordered_neighbors:
                raise HTTPException(status_code=404, detail="No NPC compounds found containing this fragment.")

            target_descriptors["x_global"] = "N/A (Fragment Query)"
            target_descriptors["y_global"] = ""
            target_descriptors["z_global"] = ""

            points_b64 = pack_similarity_points_b64(ordered_neighbors, cur)

            if body.include_pdf:
                pdf_buffer = build_pdf_report(target_descriptors, ordered_neighbors, coverages, mode="fragment")
                pdf_b64 = base64.b64encode(pdf_buffer.getvalue()).decode("ascii")
                pdf_filename = "Fragment_Substructure_Coverage_Report.pdf"

        else:
            raise HTTPException(status_code=400, detail="Mode must be either 'compound' or 'fragment'.")

        matched_ids = [
            r["NP Centric ID"]
            for r in ordered_neighbors
            if r.get("NP Centric ID") and r.get("NP Centric ID") != "UNKNOWN"
        ]

        return {
            "mode": mode,
            "match_count": len(ordered_neighbors),
            "matched_ids": matched_ids,
            "points_b64": points_b64,
            "projected_coord": projected_coord,
            "pdf_b64": pdf_b64,
            "pdf_filename": pdf_filename
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error executing custom similarity space query: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if cur:
            cur.close()
        if conn:
            release_db_conn(conn)

# ============================================================
# PDF ENGINE
# ============================================================

import urllib.request
import urllib.parse
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.ticker as ticker
from collections import Counter

from rdkit.Chem.Draw import rdMolDraw2D
from svglib.svglib import svg2rlg

from reportlab.lib.enums import TA_RIGHT, TA_CENTER
from reportlab.lib.utils import ImageReader
from reportlab.platypus import PageBreak
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch

# Logo configuration
LOGO_PATH = os.getenv("LOGO_PATH", "logo.png")

def wrap_friendly(text, max_chars=160):
    """Injects spaces after delimiters and truncates massive strings to prevent ReportLab pagination crashes."""
    if not text or str(text).strip() in ["", "—", "N/A"]: return "—"
    val = str(text).strip()
    if len(val) > max_chars:
        val = val[:max_chars] + "..."
    return val.replace('|', '| ').replace('/', '/ ').replace(',', ', ').replace(';', '; ')

def generate_cdk_or_rdkit_drawing(smiles: str, width=230, height=190):
    """Renders 2D depiction using CDK Depict SVG with local RDKit fallback. Uniform scaling applied."""
    if not smiles:
        return Spacer(width, height)
    try:
        encoded_smi = urllib.parse.quote(smiles)
        cdk_url = f"https://www.simolecule.com/cdkdepict/depict/bow/svg?smi={encoded_smi}&margin=1"
        req = urllib.request.Request(cdk_url, headers={"User-Agent": "NPHolyGrail/1.0"})
        with urllib.request.urlopen(req, timeout=3.5) as response:
            svg_data = response.read()
            drawing = svg2rlg(io.BytesIO(svg_data))
            if drawing:
                scale_factor = min(width / drawing.width, height / drawing.height)
                drawing.scale(scale_factor, scale_factor)
                drawing.width = drawing.width * scale_factor
                drawing.height = drawing.height * scale_factor
                return drawing
    except Exception:
        pass
    try:
        mol = Chem.MolFromSmiles(smiles)
        if mol:
            drawer = rdMolDraw2D.MolDraw2DSVG(width, height)
            opts = drawer.drawOptions()
            opts.clearBackground = True
            opts.bondLineWidth = 1.8
            drawer.DrawMolecule(mol)
            drawer.FinishDrawing()
            svg_str = drawer.GetDrawingText()
            drawing = svg2rlg(io.BytesIO(svg_str.encode("utf-8")))
            if drawing:
                scale_factor = min(width / drawing.width, height / drawing.height)
                drawing.scale(scale_factor, scale_factor)
                drawing.width = drawing.width * scale_factor
                drawing.height = drawing.height * scale_factor
                return drawing
    except Exception:
        pass
    return Spacer(width, height)


def generate_knn_distribution_panel(target: dict, neighbors: list) -> io.BytesIO:
    """Builds a 14-panel distribution chart grid comparing the target compound against its KNN/matches."""
    metrics = [
        ("Molecular Weight", "MW (g/mol)", "Molecular Weight"),
        ("Total Atom Count", "Total Atoms", "Total Atom Count"),
        ("Heavy Atom Count", "Heavy Atoms", "Heavy Atom Count"),
        ("Rotatable Bond Count", "Rotatable Bonds", "Rotatable Bond Count"),
        ("Chiral Center Count", "Chiral Centers", "Chiral Center Count"),
        ("Aromatic Ring Count", "Aromatic Rings", "Aromatic Ring Count"),
        ("Hydrogen Bond Acceptors", "H-Bond Acceptors", "Hydrogen Bond Acceptors"),
        ("Hydrogen Bond Donors", "H-Bond Donors", "Hydrogen Bond Donors"),
        ("Fraction sp3 C", "Fraction sp3 C", "Fraction sp3 C"),
        ("AlogP", "AlogP", "AlogP"),
        ("Topological Polar Surface Area", "TPSA (Å²)", "Topological Polar Surface Area"),
        ("Formal Charge", "Formal Charge", "Formal Charge"),
        ("QED Likeness", "QED Likeness", "QED Likeness"),
        ("Ro5 Violations", "Ro5 Violations", "Ro5 Violations"),
    ]

    int_props = [
        "Total Atom Count", "Heavy Atom Count", "Rotatable Bond Count", "Chiral Center Count",
        "Aromatic Ring Count", "Hydrogen Bond Acceptors", "Hydrogen Bond Donors",
        "Formal Charge", "Ro5 Violations"
    ]
    frac_props = ["Fraction sp3 C", "QED Likeness"]

    fig, axes = plt.subplots(5, 3, figsize=(8.0, 8.5), dpi=200)
    axes = axes.flatten()

    for idx, (db_col, label, target_key) in enumerate(metrics):
        ax = axes[idx]
        vals = []
        for n in neighbors:
            v = n.get(db_col)
            if v is not None and str(v).strip() != "":
                try:
                    vals.append(float(v))
                except (ValueError, TypeError):
                    pass

        t_float = None
        t_val = target.get(target_key)
        if t_val is not None and str(t_val).strip() != "":
            try:
                t_float = float(t_val)
            except (ValueError, TypeError):
                t_float = None

        if vals:
            arr = np.array(vals)
            mu, sigma = np.mean(arr), np.std(arr)
            med = np.median(arr)
            min_v, max_v = float(np.min(arr)), float(np.max(arr))

            plot_min = min(min_v, t_float) if t_float is not None else min_v
            plot_max = max(max_v, t_float) if t_float is not None else max_v

            if target_key in frac_props:
                bins = np.linspace(0.0, 1.0, 11)
                ax.hist(arr, bins=bins, color="#4A90E2", edgecolor="#1A365D", alpha=0.8)
                x_lo = min(0.0, plot_min) - 0.05
                x_hi = max(1.0, plot_max) + 0.05
                ax.set_xlim(x_lo, x_hi)
                ax.set_xticks(bins)

            elif target_key in int_props and (plot_max - plot_min <= 15):

                int_min = int(np.floor(plot_min))
                int_max = int(np.ceil(plot_max))
                bins = np.arange(int_min, int_max + 2) - 0.5
                ax.hist(arr, bins=bins, color="#4A90E2", edgecolor="#1A365D", alpha=0.8)
                ax.set_xticks(np.arange(int_min, int_max + 1))
                ax.set_xlim(int_min - 1.0, int_max + 1.0)

            else:

                span_min, span_max = plot_min, plot_max
                if span_max == span_min:
                    span_min -= 1.0
                    span_max += 1.0

                locator = ticker.MaxNLocator(nbins=8, integer=(target_key in int_props))
                bins = locator.tick_values(span_min, span_max)

                step = float(bins[1] - bins[0]) if len(bins) > 1 and bins[1] > bins[0] else 1.0
                while bins[0] > plot_min:
                    bins = np.insert(bins, 0, bins[0] - step)
                while bins[-1] < plot_max:
                    bins = np.append(bins, bins[-1] + step)

                ax.hist(arr, bins=bins, color="#4A90E2", edgecolor="#1A365D", alpha=0.8)
                ax.set_xticks(bins)
                pad = step * 0.35
                ax.set_xlim(bins[0] - pad, bins[-1] + pad)

            ax.xaxis.set_major_formatter(ticker.FormatStrFormatter('%g'))
            ax.tick_params(axis="x", rotation=30, labelsize=5.5)

            if t_float is not None:
                ax.axvline(t_float, color="#E53E3E", linestyle="--", linewidth=1.8, label="Target")

                y_max = ax.get_ylim()[1]
                ax.set_ylim(0, y_max * 1.25)

                x_left, x_right = ax.get_xlim()
                x_span = (x_right - x_left) if x_right > x_left else 1.0
                rel_x = (t_float - x_left) / x_span
                if rel_x < 0.14:
                    text_ha = "left"
                elif rel_x > 0.86:
                    text_ha = "right"
                else:
                    text_ha = "center"

                ax.text(
                    t_float, y_max * 1.05, f"{round(t_float, 2):g}",
                    color="#E53E3E", fontsize=6, fontweight="bold",
                    ha=text_ha, va="bottom",
                    bbox=dict(facecolor='white', alpha=0.8, edgecolor='none', pad=1)
                )

            ax.set_title(label, fontsize=9.0, fontweight="bold", color="#1A365D", pad=4)
            ax.tick_params(axis="y", labelsize=6.5)
            ax.grid(axis="y", linestyle=":", alpha=0.5)

            stats_text = f"Mean: {mu:.2f} ± {sigma:.2f} | Med: {med:.2f}"
            ax.text(0.5, -0.32, stats_text, transform=ax.transAxes, ha='center', va='top', fontsize=8, color="#4A5568")
        else:
            ax.text(0.5, 0.5, "No Data", horizontalalignment="center", verticalalignment="center")

    axes[-1].axis('off')

    fig.align_xlabels(axes)
    plt.tight_layout(pad=1.4, h_pad=1.8)
    buf = io.BytesIO()
    plt.savefig(buf, format="png", bbox_inches="tight")
    plt.close(fig)
    buf.seek(0)
    return buf


def build_pdf_report(target: dict, neighbors: list, distances: list, mode: str = "compound") -> io.BytesIO:
    export_time = time.strftime('%Y-%m-%d %H:%M')
    n_neighbors = len(neighbors)
    is_fragment = (mode == "fragment") or any("%" in str(d) for d in distances)
    
    def page_footer_and_footnotes(canvas, doc):
        """Draws footers, page numbers, generation stamp, and absolute bottom-anchored footnotes."""
        canvas.saveState()
        
        if doc.page == 1:
            canvas.setFont("Helvetica-Oblique", 7.5)
            canvas.setFillColor(colors.HexColor("#718096"))
            canvas.drawString(36, 42, "* Stereochemistry Flag: 0 = No Stereocenters, 1 = Partially Defined Stereocenters, 2 = All Stereocenters Defined.")

        canvas.setFont("Helvetica-Bold", 8)
        canvas.setFillColor(colors.HexColor("#1A365D"))
        canvas.drawString(36, 24, "NP Centric Similarity Report")
        
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.HexColor("#718096"))
        canvas.drawString(36, 14, f"Generated: {export_time}")
        
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#1A365D"))
        canvas.drawRightString(letter[0] - 36, 24, f"Page {doc.page}")
        canvas.restoreState()

    pdf_buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        pdf_buffer, pagesize=letter,
        leftMargin=36, rightMargin=36, topMargin=36, bottomMargin=54
    )

    styles = getSampleStyleSheet()
    COLOR_PRIMARY = colors.HexColor("#1A365D")
    COLOR_SECONDARY = colors.HexColor("#4A90E2")
    COLOR_BG = colors.HexColor("#F7FAFC")
    COLOR_MUTED = colors.HexColor("#718096")

    title_style = ParagraphStyle("RTitle", parent=styles["Heading1"], fontSize=18, textColor=COLOR_PRIMARY, fontName="Helvetica-Bold", spaceAfter=2)
    subtitle_style = ParagraphStyle("RSubtitle", parent=styles["Normal"], fontSize=8.5, textColor=COLOR_MUTED, fontName="Helvetica")
    section_h = ParagraphStyle("RSecH", parent=styles["Heading2"], fontSize=11, textColor=COLOR_PRIMARY, fontName="Helvetica-Bold", spaceBefore=6, spaceAfter=4)
    section_h_tight = ParagraphStyle("RSecHTight", parent=styles["Heading2"], fontSize=11, textColor=COLOR_PRIMARY, fontName="Helvetica-Bold", spaceBefore=0, spaceAfter=4)
    
    cell_b = ParagraphStyle("RCellB", fontSize=7.5, leading=9.5, fontName="Helvetica-Bold", textColor=COLOR_PRIMARY, wordWrap='CJK')
    cell_r = ParagraphStyle("RCellR", fontSize=7.5, leading=9.5, fontName="Helvetica", wordWrap='CJK')
    cell_h = ParagraphStyle("RCellH", fontSize=7.5, leading=9.5, fontName="Helvetica-Bold", textColor=colors.white)
    cell_h_center = ParagraphStyle("RCellHCenter", fontSize=7.5, leading=9.5, fontName="Helvetica-Bold", alignment=TA_CENTER, textColor=colors.white)
    bullet_style = ParagraphStyle("Bullet", parent=styles["Normal"], fontSize=8.5, leading=11, fontName="Helvetica", textColor=COLOR_PRIMARY)

    def safe_int(val, default="0"):
        if val is None or str(val).strip() in ["", "N/A", "None"]: return default
        return str(val)

    def safe_float(val, fmt="{:.2f}", default="0.00"):
        if val is None or str(val).strip() in ["", "N/A", "None"]: return default
        try: return fmt.format(float(val))
        except (ValueError, TypeError): return str(val)

    def format_coords(x, y, z):
        x_str = str(x).strip() if x is not None else ""
        y_str = str(y).strip() if y is not None else ""
        z_str = str(z).strip() if z is not None else ""
        if x_str.startswith("N/A") or (x_str and not y_str and not z_str):
            return x_str
        return f"({safe_float(x)}, {safe_float(y)}, {safe_float(z)})"

    story = []

    # ========================================================
    # PAGE 1: TARGET NODE COMPLETE PROFILE
    # ========================================================
    logo_flowable = Spacer(100, 36)
    if os.path.exists(LOGO_PATH):
        try:
            img = ImageReader(LOGO_PATH)
            iw, ih = img.getSize()
            target_width = 140
            target_height = target_width * (ih / float(iw))
            logo_flowable = Image(LOGO_PATH, width=target_width, height=target_height)
        except Exception:
            pass

    TId_style = ParagraphStyle("TId", fontSize=18, leading=18, textColor=COLOR_PRIMARY, fontName="Helvetica-Bold", spaceBefore=0, spaceAfter=0, leftIndent=0, rightIndent=0, topPadding=0, bottomPadding=0)
    CId_style = ParagraphStyle("CId", fontSize=18, leading=18, alignment=TA_RIGHT, textColor=COLOR_SECONDARY, fontName="Helvetica-Bold", spaceBefore=0, spaceAfter=0, leftIndent=0, rightIndent=0, topPadding=0, bottomPadding=0)

    title_p = Paragraph(f"<b>{target.get('NP Centric ID', 'NP-UNKNOWN')}</b>", TId_style)
    cluster_p = Paragraph(f"Cluster: <b>{target.get('Cluster Assignment', 'N/A')}</b>", CId_style)

    header_table = Table([
        [logo_flowable, ""],
        [title_p, cluster_p]
    ], colWidths=[240, 300])
    
    header_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (0, 0), "TOP"), 
        ("VALIGN", (0, 1), (-1, 1), "BOTTOM"), 
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 6),
        ("TOPPADDING", (0, 1), (-1, 1), 0),
    ]))
    story.append(header_table)
    story.append(HRFlowable(width="100%", thickness=1.5, color=COLOR_PRIMARY, spaceAfter=8))

    smiles_str = target.get("Standard Isomeric SMILES") or ""
    mol_drawing = generate_cdk_or_rdkit_drawing(smiles_str, width=225, height=215)

    props_data = [
        [Paragraph("Molecular Formula", cell_b), Paragraph(wrap_friendly(target.get("Molecular Formula")), cell_r)],
        [Paragraph("Molecular Weight", cell_b), Paragraph(f"{safe_float(target.get('Molecular Weight'))} g/mol", cell_r)],
        [Paragraph("Total Atom Count", cell_b), Paragraph(safe_int(target.get("Total Atom Count")), cell_r)],
        [Paragraph("Heavy Atom Count", cell_b), Paragraph(safe_int(target.get("Heavy Atom Count")), cell_r)],
        [Paragraph("Rotatable Bond Count", cell_b), Paragraph(safe_int(target.get("Rotatable Bond Count")), cell_r)],
        [Paragraph("Chiral Center Count", cell_b), Paragraph(safe_int(target.get("Chiral Center Count")), cell_r)],
        [Paragraph("Aromatic Ring Count", cell_b), Paragraph(safe_int(target.get("Aromatic Ring Count")), cell_r)],
        [Paragraph("Hydrogen Bond Acceptors", cell_b), Paragraph(safe_int(target.get("Hydrogen Bond Acceptors")), cell_r)],
        [Paragraph("Hydrogen Bond Donors", cell_b), Paragraph(safe_int(target.get("Hydrogen Bond Donors")), cell_r)],
        [Paragraph("Fraction sp3 C", cell_b), Paragraph(safe_float(target.get("Fraction sp3 C")), cell_r)],
        [Paragraph("AlogP", cell_b), Paragraph(safe_float(target.get("AlogP")), cell_r)],
        [Paragraph("Topological Polar Surface Area", cell_b), Paragraph(f"{safe_float(target.get('Topological Polar Surface Area'))} Å²", cell_r)],
        [Paragraph("Formal Charge", cell_b), Paragraph(safe_int(target.get("Formal Charge")), cell_r)],
        [Paragraph("QED Drug-Likeness", cell_b), Paragraph(safe_float(target.get("QED Likeness")), cell_r)],
        [Paragraph("Lipinski Ro5 Violations", cell_b), Paragraph(safe_int(target.get("Ro5 Violations")), cell_r)],
        [Paragraph("Stereochemistry Flag*", cell_b), Paragraph(safe_int(target.get("Stereochemistry Flag")), cell_r)],
        [Paragraph("Local Coord (x, y, z)", cell_b), Paragraph(format_coords(target.get('x_local'), target.get('y_local'), target.get('z_local')), cell_r)],
        [Paragraph("Global Coord (x, y, z)", cell_b), Paragraph(format_coords(target.get('x_global'), target.get('y_global'), target.get('z_global')), cell_r)],
    ]
    props_table = Table(props_data, colWidths=[150, 155])
    props_table.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E0")),
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, COLOR_BG]),
        ("TOPPADDING", (0, 0), (-1, -1), 1.4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.4),
    ]))

    right_panel = Table([
        [Paragraph("Compound Information", section_h_tight)],
        [props_table]
    ], colWidths=[305])
    right_panel.setStyle(TableStyle([
        ("PADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (0, 0), 4),
    ]))

    top_block = Table([[mol_drawing, right_panel]], colWidths=[235, 305])
    top_block.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ALIGN", (0, 0), (0, 0), "CENTER"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(top_block)
    story.append(Spacer(1, 8))

    # Taxonomy & Biological Origin
    story.append(Paragraph("Chemical Taxonomy & Biological Origin", section_h))
    tax_data = [
        [Paragraph("Class Hierarchy", cell_b), Paragraph(wrap_friendly(f"{target.get('Chemical Super Class') or 'N/A'} &rarr; {target.get('Chemical Class') or 'N/A'} &rarr; {target.get('Chemical Subclass') or 'N/A'}"), cell_r)],
        [Paragraph("NP Pathway / Superclass", cell_b), Paragraph(wrap_friendly(f"{target.get('NP Pathway') or 'N/A'} / {target.get('NP Super Class') or 'N/A'}"), cell_r)],
        [Paragraph("Direct Parent", cell_b), Paragraph(wrap_friendly(target.get("Direct Parent Classification")), cell_r)],
        [Paragraph("Organism(s)", cell_b), Paragraph(wrap_friendly(target.get("Organism(s)") or "Unknown / Unspecified"), cell_r)]
    ]
    tax_table = Table(tax_data, colWidths=[130, 410], style=[
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ("BACKGROUND", (0, 0), (0, -1), COLOR_BG),
        ("TOPPADDING", (0, 0), (-1, -1), 1.8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.8),
    ])
    story.append(tax_table)
    story.append(Spacer(1, 8))

    # Cross-Database Identifiers
    story.append(Paragraph("Cross-Database Identifiers", section_h))
    id_data = [
        [Paragraph("COCONUT | ChEMBL | PubChem", cell_b), Paragraph(f"{target.get('COCONUT ID') or '—'} | {target.get('ChEMBL ID') or '—'} | {target.get('PubChem ID') or '—'}", cell_r)],
        [Paragraph("DOI(s)", cell_b), Paragraph(wrap_friendly(target.get("DOI(s)")), cell_r)],
    ]
    id_table = Table(id_data, colWidths=[160, 380], style=[
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ("BACKGROUND", (0, 0), (0, -1), COLOR_BG),
        ("TOPPADDING", (0, 0), (-1, -1), 1.8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.8),
    ])
    story.append(id_table)

    # ========================================================
    # PAGE 2: DISTRIBUTION ANALYTICS
    # ========================================================
    story.append(PageBreak())

    if is_fragment:
        story.append(Paragraph(f"Top-{n_neighbors} Fragment Matches: Physicochemical Distributions", title_style))
        story.append(Paragraph(f"Continuous descriptor distributions across the top-{n_neighbors} substructure matches ranked by heavy-atom coverage. Red dashed line indicates query fragment position. All values pertain ONLY to the top-{n_neighbors} matched compounds. Data does NOT encompass all NP Centric entries.", subtitle_style))
    else:
        story.append(Paragraph(f"KNN={n_neighbors} Physicochemical Distributions", title_style))
        story.append(Paragraph(f"Continuous descriptor distributions across the top-{n_neighbors} nearest structural neighbors (ECFP4 Tanimoto). Red dashed line indicates target compound position. All values pertain ONLY to the top-{n_neighbors} nearest structural neighbors. Data does NOT encompass all NP Centric entries.", subtitle_style))

    story.append(Spacer(1, 4))
    story.append(HRFlowable(width="100%", thickness=1.2, color=COLOR_PRIMARY, spaceAfter=8))

    if distances:
        metric_floats = []
        for d in distances:
            if d is not None and str(d).strip() != "":
                try:
                    metric_floats.append(float(str(d).replace("%", "").strip()))
                except (ValueError, TypeError):
                    pass

        if metric_floats:
            if is_fragment:
                stats_data = [
                    [Paragraph(f"&bull; <b>Minimum Coverage:</b> {min(metric_floats):.1f}%", bullet_style),
                     Paragraph(f"&bull; <b>Average Coverage:</b> {np.mean(metric_floats):.1f}%", bullet_style)],
                    [Paragraph(f"&bull; <b>Maximum Coverage:</b> {max(metric_floats):.1f}%", bullet_style),
                     Paragraph(f"&bull; <b>Standard Deviation:</b> {np.std(metric_floats):.1f}%", bullet_style)]
                ]
            else:
                stats_data = [
                    [Paragraph(f"&bull; <b>Minimum Distance:</b> {min(metric_floats):.4f}", bullet_style),
                     Paragraph(f"&bull; <b>Average Distance:</b> {np.mean(metric_floats):.4f}", bullet_style)],
                    [Paragraph(f"&bull; <b>Maximum Distance:</b> {max(metric_floats):.4f}", bullet_style),
                     Paragraph(f"&bull; <b>Standard Deviation:</b> {np.std(metric_floats):.4f}", bullet_style)]
                ]
            stats_table = Table(stats_data, colWidths=[270, 270])
            stats_table.setStyle(TableStyle([
                ("PADDING", (0, 0), (-1, -1), 1),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4)
            ]))
            story.append(stats_table)
            story.append(Spacer(1, 4))

    chart_buf = generate_knn_distribution_panel(target, neighbors)
    story.append(Image(chart_buf, width=7.2*inch, height=7.65*inch))
    
    # ========================================================
    # PAGE 3: DOMINANT TRAITS & SCAFFOLDS
    # ========================================================
    story.append(PageBreak())
    if is_fragment:
        story.append(Paragraph(f"Top-{n_neighbors} Fragment Matches: Dominant Traits", title_style))
        story.append(Paragraph(f"Most frequent chemical scaffolds, classifications and biological origins across the top-{n_neighbors} substructure matches.", subtitle_style))
    else:
        story.append(Paragraph(f"KNN={n_neighbors} Dominant Traits", title_style))
        story.append(Paragraph(f"Most frequent chemical scaffolds, classifications and biological origins across the top-{n_neighbors} nearest structural neighbors.", subtitle_style))
    story.append(Spacer(1, 4))
    story.append(HRFlowable(width="100%", thickness=1.2, color=COLOR_PRIMARY, spaceAfter=12))

    # Top Core Scaffolds
    scaffold_counts = Counter([n.get("Murcko Scaffold") for n in neighbors if n.get("Murcko Scaffold") and str(n.get("Murcko Scaffold")).strip() not in ["", "N/A", "None", "Unknown"]])
    if scaffold_counts:
        story.append(Paragraph("Top-5 Core Scaffolds", section_h))
        top_scaffolds = scaffold_counts.most_common(5)
        
        img_row = []
        txt_row = []
        
        for smi, cnt in top_scaffolds:
            img = generate_cdk_or_rdkit_drawing(smi, width=80, height=80)
            pct = (cnt / len(neighbors)) * 100
            txt = Paragraph(f"<b>{pct:.1f}%</b> ({cnt})", ParagraphStyle("scaf", fontSize=8, alignment=TA_CENTER, textColor=COLOR_SECONDARY))
            img_row.append(img)
            txt_row.append(txt)
            
        while len(img_row) < 5:
            img_row.append(Spacer(80, 80))
            txt_row.append("")
            
        scaf_table = Table([img_row, txt_row], colWidths=[108]*5)
        scaf_table.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, 0), "BOTTOM"),
            ("VALIGN", (0, 1), (-1, 1), "TOP"),
            ("ALIGN", (0,0), (-1,-1), "CENTER"),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
            ("TOPPADDING", (0, 1), (-1, 1), 0),
        ]))
        story.append(scaf_table)
        story.append(Spacer(1, 16))

    def build_trait_storage_bar(col_name, title):
        valid_items = []
        unlabeled_count = 0
        
        for n in neighbors:
            val = str(n.get(col_name, "")).strip()
            if val in ["", "N/A", "None", "Unknown", "nan"]:
                unlabeled_count += 1
            else:
                valid_items.extend([v.strip() for v in val.split('|') if v.strip()])
                
        total_elements = len(valid_items) + unlabeled_count
        if total_elements == 0: return Spacer(1,1)
        
        raw_counts = Counter(valid_items)
        top_all = raw_counts.most_common()
        top5 = top_all[:5]
        top5_count = sum(c for _, c in top5)
        other_count = len(valid_items) - top5_count
        
        segments = []
        palette = ["#4A90E2", "#E53E3E", "#48BB78", "#D69E2E", "#9F7AEA"]
        
        for idx, (val, cnt) in enumerate(top5):
            segments.append({"name": val, "count": cnt, "color": palette[idx]})
        
        if other_count > 0:
            segments.append({"name": "Other", "count": other_count, "color": "#A0AEC0"})
        if unlabeled_count > 0:
            segments.append({"name": "Unassigned / Missing", "count": unlabeled_count, "color": "#E2E8F0"})
            
        active_segments = [s for s in segments if s["count"] > 0]
        if not active_segments: return Spacer(1,1)
        
        bar_width = 250
        col_widths = [(s["count"] / total_elements) * bar_width for s in active_segments]
        
        bar_table = Table([["" for _ in active_segments]], colWidths=col_widths, rowHeights=[10])
        bar_styles = [("GRID", (0,0), (-1,-1), 0.5, colors.white), ("TOPPADDING", (0,0), (-1,-1), 0), ("BOTTOMPADDING", (0,0), (-1,-1), 0)]
        for i, seg in enumerate(active_segments):
            bar_styles.append(("BACKGROUND", (i, 0), (i, 0), colors.HexColor(seg["color"])))
        bar_table.setStyle(TableStyle(bar_styles))
        
        legend_rows = []
        for seg in active_segments:
            pct = (seg["count"] / total_elements) * 100
            swatch = Table([[""]], colWidths=[8], rowHeights=[8])
            swatch.setStyle(TableStyle([("BACKGROUND", (0,0), (0,0), colors.HexColor(seg["color"]))]))
            
            lbl = Paragraph(f"<font color='#2D3748'><b>{pct:.1f}%</b> ({seg['count']})</font> <font color='#4A5568'>{wrap_friendly(seg['name'], max_chars=80)}</font>", ParagraphStyle("L", fontSize=7, fontName="Helvetica", leading=9))
            legend_rows.append([swatch, lbl])
            
        leg_table = Table(legend_rows, colWidths=[12, 238])
        leg_table.setStyle(TableStyle([("VALIGN", (0,0), (-1,-1), "TOP"), ("TOPPADDING", (0,0), (-1,-1), 1), ("BOTTOMPADDING", (0,0), (-1,-1), 1), ("LEFTPADDING", (0,0), (-1,-1), 0)]))
        
        title_p = Paragraph(f"<b>{title}</b>", ParagraphStyle("TH", fontSize=9, textColor=COLOR_PRIMARY, fontName="Helvetica-Bold", spaceAfter=4))
        
        wrapper = Table([[title_p], [bar_table], [Spacer(1, 2)], [leg_table]], colWidths=[250])
        wrapper.setStyle(TableStyle([("PADDING", (0,0), (-1,-1), 0)]))
        return wrapper

    bio_traits = [("Organism(s)", "Organisms"), ("NP Pathway", "NP Pathways"), ("NP Super Class", "NP Super Classes"), ("NP Class", "NP Classes")]
    chem_traits = [("Chemical Super Class", "Chemical Super Classes"), ("Chemical Class", "Chemical Classes"), ("Chemical Subclass", "Chemical Subclasses"), ("Direct Parent Classification", "Direct Parents")]

    trait_rows = []
    for (bio_col, bio_title), (chem_col, chem_title) in zip(bio_traits, chem_traits):
        b_blk = build_trait_storage_bar(bio_col, bio_title)
        c_blk = build_trait_storage_bar(chem_col, chem_title)
        trait_rows.append([b_blk, c_blk])

    if trait_rows:
        story.append(Paragraph("Dominant Biological Origins and Chemical Classifications", section_h))
        trait_table = Table(trait_rows, colWidths=[270, 270])
        trait_table.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 14)
        ]))
        story.append(trait_table)

    # ========================================================
    # PAGE 4+: TOP STRUCTURAL NEIGHBORS / MATCHES LEDGER
    # ========================================================
    story.append(PageBreak())

    if is_fragment:
        story.append(Paragraph(f"Top Substructure Matches (Top {n_neighbors})", title_style))
        story.append(Paragraph("Ranked full-database substructure matches sorted by heavy-atom coverage percentage.", subtitle_style))
    else:
        story.append(Paragraph(f"Top Structural Neighbors (KNN={n_neighbors})", title_style))
        story.append(Paragraph("Ranked continuous Tanimoto nearest-neighbors from the global NP Centric ECFP4 fingerprint distribution.", subtitle_style))

    story.append(Spacer(1, 4))
    story.append(HRFlowable(width="100%", thickness=1.2, color=COLOR_PRIMARY, spaceAfter=8))

    fourth_col_header = "Coverage" if is_fragment else "Tanimoto<br/>Dist."

    ledger_rows = [[
        Paragraph("Rank", cell_h_center),
        Paragraph("Cluster<br/>ID", cell_h),
        Paragraph("NPC ID", cell_h),
        Paragraph(fourth_col_header, cell_h),
        Paragraph("Chemical Class", cell_h),
        Paragraph("NP Pathway", cell_h),
        Paragraph("Organism(s)", cell_h),
        Paragraph("Name", cell_h),
        Paragraph("Molecular<br/>Formula", cell_h)
    ]]

    for idx, (nb, dist) in enumerate(zip(neighbors, distances), start=1):
        if not dist:
            metric_display = "—"
        elif is_fragment or "%" in str(dist):
            metric_display = str(dist)
        else:
            try:
                metric_display = f"{float(dist):.4f}"
            except (ValueError, TypeError):
                metric_display = str(dist)

        ledger_rows.append([
            Paragraph(f"#{idx}", ParagraphStyle("RCellRId", parent=cell_r, alignment=TA_CENTER)),
            Paragraph(str(nb.get("Cluster Assignment") or "—"), cell_r),
            Paragraph(str(nb.get("NP Centric ID") or "—"), cell_b),
            Paragraph(metric_display, cell_r),
            Paragraph(wrap_friendly(nb.get("Chemical Class")), cell_r),
            Paragraph(wrap_friendly(nb.get("NP Pathway")), cell_r),
            Paragraph(wrap_friendly(nb.get("Organism(s)")), cell_r),
            Paragraph(wrap_friendly(nb.get("Name")), cell_r),
            Paragraph(wrap_friendly(nb.get("Molecular Formula")), cell_r)
        ])

    ledger_table = Table(
        ledger_rows,
        colWidths=[34, 42, 62, 50, 67, 58, 72, 90, 65],
        repeatRows=1
    )
    ledger_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), COLOR_PRIMARY),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E0")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, COLOR_BG]),
        ("TOPPADDING", (0, 0), (-1, -1), 2.0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.0),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story.append(ledger_table)

    doc.build(story, onFirstPage=page_footer_and_footnotes, onLaterPages=page_footer_and_footnotes)
    pdf_buffer.seek(0)
    return pdf_buffer


@app.get("/compound/{npc_id}/report.pdf")
def export_compound_pdf_report(
    npc_id: str,
    k: int = Query(50, ge=10, le=100)
):
    conn = None
    cur = None
    try:
        conn = get_db_conn()
        cur = conn.cursor()

        cur.execute('SELECT * FROM compound_master WHERE "NP Centric ID" = %s;', (npc_id,))
        target = cur.fetchone()

        if not target:
            raise HTTPException(status_code=404, detail="Compound not found")

        if k <= 50:
            raw_knn_compounds = target.get("KNN_50_compounds") or target.get("knn_50_compounds") or ""
            raw_knn_distances = target.get("KNN_50_distances") or target.get("knn_50_distances") or ""

            neighbor_ids = [x.strip() for x in raw_knn_compounds.split(";") if x.strip()][:k]
            neighbor_dists = [x.strip() for x in raw_knn_distances.split(";") if x.strip()][:k]

            neighbors_dict = {}
            if neighbor_ids:
                cur.execute("""
                    SELECT "NP Centric ID", "Cluster Assignment", "Molecular Weight", "AlogP",
                           "Topological Polar Surface Area", "Hydrogen Bond Donors", "Hydrogen Bond Acceptors",
                           "Fraction sp3 C", "Rotatable Bond Count", "QED Likeness", "Chemical Class",
                           "Molecular Formula", "NP Pathway", "Organism(s)", "Total Atom Count",
                           "Heavy Atom Count", "Chiral Center Count", "Aromatic Ring Count",
                           "Formal Charge", "Ro5 Violations", "Name", "Murcko Scaffold",
                           "NP Super Class", "NP Class", "Chemical Super Class",
                           "Chemical Subclass", "Direct Parent Classification"
                    FROM compound_master WHERE "NP Centric ID" = ANY(%s);
                """, (neighbor_ids,))

                for row in cur.fetchall():
                    neighbors_dict[row["NP Centric ID"]] = row

            ordered_neighbors = [neighbors_dict.get(nid, {"NP Centric ID": nid}) for nid in neighbor_ids]

        else:
            smiles = target.get("Standard Isomeric SMILES")
            fixed_inchi = target.get("Fixed-H InChI")
            mol = Chem.MolFromSmiles(smiles) if smiles else (Chem.MolFromInchi(fixed_inchi) if fixed_inchi else None)
            if not mol:
                raise HTTPException(status_code=400, detail="Could not parse compound structure for extended neighbor search.")

            query_arr = mol_to_numpy_fp(mol)
            neighbor_inchis, neighbor_dists = scan_h5_top_neighbors(
                query_arr,
                h5_filepath=H5_PATH,
                top_k=k,
                exclude_inchi=fixed_inchi
            )

            cur.execute("""
                SELECT "NP Centric ID", "Cluster Assignment", "Molecular Weight", "AlogP",
                       "Topological Polar Surface Area", "Hydrogen Bond Donors", "Hydrogen Bond Acceptors",
                       "Fraction sp3 C", "Rotatable Bond Count", "QED Likeness", "Chemical Class",
                       "Molecular Formula", "NP Pathway", "Organism(s)", "Total Atom Count",
                       "Heavy Atom Count", "Chiral Center Count", "Aromatic Ring Count",
                       "Formal Charge", "Ro5 Violations", "Name", "Murcko Scaffold",
                       "NP Super Class", "NP Class", "Chemical Super Class",
                       "Chemical Subclass", "Direct Parent Classification",
                       "Fixed-H InChI"
                FROM compound_master WHERE "Fixed-H InChI" = ANY(%s);
            """, (neighbor_inchis,))

            rows_by_inchi = {r["Fixed-H InChI"]: r for r in cur.fetchall() if r.get("Fixed-H InChI")}
            ordered_neighbors = [rows_by_inchi.get(inc, {"NP Centric ID": "UNKNOWN"}) for inc in neighbor_inchis]

        pdf_buffer = build_pdf_report(target, ordered_neighbors, neighbor_dists, mode="compound")

        return StreamingResponse(
            pdf_buffer,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{npc_id}_KNN{len(ordered_neighbors)}_Report.pdf"',
                "Access-Control-Expose-Headers": "Content-Disposition"
            }
        )

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error generating PDF for {npc_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if cur:
            cur.close()
        if conn:
            release_db_conn(conn)

# ============================================================
# CSV DATABASE EXPORT ENGINE (GLOBAL, SEARCH, SIMILARITY, CLUSTER)
# ============================================================
GLOBAL_CSV_PATH = os.getenv("GLOBAL_CSV_PATH", "path/to/master_export.csv")

EXPORT_COLUMNS = [
    "Source", "COCONUT ID", "ChEMBL ID", "PubChem ID", "SMILES String",
    "InChI", "InChI Key", "Standard Isomeric SMILES", "Standard InChI",
    "Standard InChI Key", "Fixed-H InChI", "Fixed-H InChI Key", "Name",
    "Molecular Formula", "Molecular Weight", "Total Atom Count",
    "Heavy Atom Count", "Rotatable Bond Count", "Chiral Center Count",
    "Aromatic Ring Count", "Hydrogen Bond Acceptors",
    "Hydrogen Bond Donors", "Fraction sp3 C", "AlogP", "QED Likeness",
    "Ro5 Violations", "Topological Polar Surface Area", "Murcko Scaffold",
    "Formal Charge", "NP Flag", "Stereochemistry Flag", "Chemical Class",
    "Chemical Subclass", "Chemical Super Class",
    "Direct Parent Classification", "NP Pathway", "NP Super Class",
    "NP Class", "Organism(s)", "DOI(s)", "Tanimoto_Threshold_Used",
    "Cluster Assignment", "Cluster Size", "Medoid", "KNN_used",
    "KNN_neighbors", "KNN_distances", "direct_connections",
    "bidirectional_connections", "x_local", "y_local", "z_local",
    "volume_ratio", "coplanarity_risk", "worst_edge_error",
    "node_infiltrators_raw", "node_infiltrators_norm", "cluster_stress",
    "cluster_rmsd", "cluster_edges_within_5pct",
    "cluster_edges_within_10pct", "cluster_edges_within_20pct",
    "cluster_edges_over_20pct", "cluster_mean_infiltrators",
    "cluster_median_infiltrators", "cluster_std_infiltrators", "x_global",
    "y_global", "z_global", "global_density_raw",
    "global_density_normalized", "xyz", "NP Centric ID", "KNN_50_compounds",
    "KNN_50_distances"
]

EXPORT_SELECT_SQL = ", ".join(f'cm."{col}"' for col in EXPORT_COLUMNS)


def stream_csv_rows(sql_query: str, params=None, batch_size: int = 5000):
    """
    Streams PostgreSQL query results directly as CSV chunks using a server-side
    named cursor and raw tuples so large exports keep memory usage flat.
    """
    conn = None
    cur = None
    try:
        conn = get_db_conn()
        cursor_name = f"csv_export_{uuid.uuid4().hex}"
        cur = conn.cursor(name=cursor_name, cursor_factory=psycopg2.extensions.cursor)
        cur.itersize = batch_size
        cur.execute(sql_query, params)

        header_buf = io.StringIO()
        csv.writer(header_buf).writerow(EXPORT_COLUMNS)
        yield header_buf.getvalue()

        while True:
            rows = cur.fetchmany(batch_size)
            if not rows:
                break
            chunk_buf = io.StringIO()
            csv.writer(chunk_buf).writerows(rows)
            yield chunk_buf.getvalue()
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
            release_db_conn(conn)


@app.get("/export/global")
def export_global_csv():
    filename = "NP_Centric_Database_Full.csv"
    if os.path.exists(GLOBAL_CSV_PATH):
        return FileResponse(
            path=GLOBAL_CSV_PATH,
            media_type="text/csv",
            filename=filename,
            headers={"Access-Control-Expose-Headers": "Content-Disposition"}
        )

    print(f"WARNING: Static CSV not found at {GLOBAL_CSV_PATH}; streaming full database from PostgreSQL.")
    query = f"SELECT {EXPORT_SELECT_SQL} FROM compound_master cm;"
    return StreamingResponse(
        stream_csv_rows(query),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition"
        }
    )


@app.post("/export/search")
def export_search_csv(filters: SearchFilters):
    conditions, params = build_search_where_clause(filters)
    if not conditions:
        return export_global_csv()

    where_clause = " AND ".join(conditions)
    query = f"""
        SELECT {EXPORT_SELECT_SQL}
        FROM compound_master cm
        WHERE {where_clause}
          AND cm.x_global IS NOT NULL;
    """
    return StreamingResponse(
        stream_csv_rows(query, params),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="NP_Centric_Search_Export.csv"',
            "Access-Control-Expose-Headers": "Content-Disposition"
        }
    )


class SimilarityExportRequest(BaseModel):
    npc_ids: List[str]
    mode: str = "compound"


@app.post("/export/similarity")
def export_similarity_csv(body: SimilarityExportRequest):
    clean_ids = [nid.strip() for nid in body.npc_ids if nid and nid.strip()]
    if not clean_ids:
        raise HTTPException(status_code=400, detail="No compound IDs provided for export.")

    query = f"""
        SELECT {EXPORT_SELECT_SQL}
        FROM compound_master cm
        JOIN unnest(%s::text[]) WITH ORDINALITY AS ord(npc_id, ord_rank)
          ON cm."NP Centric ID" = ord.npc_id
        ORDER BY ord.ord_rank ASC;
    """
    mode_tag = "Novel_Compound" if body.mode == "compound" else "Fragment"
    filename = f"NP_Centric_{mode_tag}_Similarity_Export.csv"

    return StreamingResponse(
        stream_csv_rows(query, (clean_ids,)),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition"
        }
    )


@app.get("/export/cluster/{cluster_id}")
def export_cluster_csv(cluster_id: int):
    query = f"""
        SELECT {EXPORT_SELECT_SQL}
        FROM compound_master cm
        WHERE cm."Cluster Assignment" = %s;
    """
    filename = f"NP_Centric_Cluster_{cluster_id}_Export.csv"
    return StreamingResponse(
        stream_csv_rows(query, (cluster_id,)),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition"
        }
    )