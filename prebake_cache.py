# prebake_cache.py
import gzip
import json
import os
import shutil
import struct
import time
import msgpack
import psycopg2.extensions

from api import get_db_conn, release_db_conn, pad_bytes, db_pool

CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static_cache")


def write_raw_and_gz(filename: str, payload: bytes):
    raw_path = os.path.join(CACHE_DIR, filename)
    gz_path = raw_path + ".gz"

    with open(raw_path, "wb") as f:
        f.write(payload)

    with gzip.open(gz_path, "wb", compresslevel=6) as gz:
        gz.write(payload)

    raw_mb = os.path.getsize(raw_path) / (1024 * 1024)
    gz_mb = os.path.getsize(gz_path) / (1024 * 1024)
    print(f"  -> Saved {filename}: {raw_mb:.2f} MB raw | {gz_mb:.2f} MB gzipped")


def bake_initial_view():
    print("[1/5] Baking initial_view.json...")
    t0 = time.perf_counter()
    conn = get_db_conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT
                MIN(x_global) AS x_min, MAX(x_global) AS x_max,
                MIN(y_global) AS y_min, MAX(y_global) AS y_max,
                MIN(z_global) AS z_min, MAX(z_global) AS z_max
            FROM compound_master;
        """)
        bounds = cur.fetchone()

        cur.execute("SELECT COUNT(*) AS total_compounds FROM compound_master;")
        total_compounds = cur.fetchone()["total_compounds"]

        cur.execute("SELECT COUNT(*) AS total_clusters FROM cluster_meshes_lod;")
        total_clusters = cur.fetchone()["total_clusters"]
        cur.close()

        data = {
            "camera": {"position": [0, 0, 550], "target": [0, 0, 0]},
            "bounds": {
                "x_min": bounds["x_min"], "x_max": bounds["x_max"],
                "y_min": bounds["y_min"], "y_max": bounds["y_max"],
                "z_min": bounds["z_min"], "z_max": bounds["z_max"],
            },
            "statistics": {
                "total_compounds": total_compounds,
                "total_clusters": total_clusters,
            },
            "default_radius": 50,
        }
        payload = json.dumps(data, default=float).encode("utf-8")
        write_raw_and_gz("initial_view.json", payload)
        print(f"     Done in {time.perf_counter() - t0:.2f}s")
    finally:
        release_db_conn(conn)


def bake_search_bounds():
    print("[2/5] Baking bounds.json (with pipe-delimited deduplication)...")
    t0 = time.perf_counter()
    conn = get_db_conn()
    try:
        cur = conn.cursor()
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
        num = cur.fetchone()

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
        cat = cur.fetchone()
        cur.close()

        def safe_round(val, decimals=2):
            return round(float(val), decimals) if val is not None else None

        def split_and_dedup(raw_list):
            if not raw_list:
                return []
            unique_vals = set()
            for opt in raw_list:
                if opt is None:
                    continue
                for part in str(opt).split("|"):
                    clean = part.strip()
                    if clean:
                        unique_vals.add(clean)
            return sorted(unique_vals, key=str.lower)

        data = {
            "mwMin": safe_round(num["mw_min"]), "mwMax": safe_round(num["mw_max"]),
            "totalAtomMin": num["ta_min"], "totalAtomMax": num["ta_max"],
            "heavyAtomMin": num["ha_min"], "heavyAtomMax": num["ha_max"],
            "rotatableBondMin": num["rb_min"], "rotatableBondMax": num["rb_max"],
            "chiralCenterMin": num["cc_min"], "chiralCenterMax": num["cc_max"],
            "aromaticRingMin": num["ar_min"], "aromaticRingMax": num["ar_max"],
            "hbaMin": num["hba_min"], "hbaMax": num["hba_max"],
            "hbdMin": num["hbd_min"], "hbdMax": num["hbd_max"],
            "fracSp3Min": safe_round(num["fsp3_min"]), "fracSp3Max": safe_round(num["fsp3_max"]),
            "alogpMin": safe_round(num["alogp_min"]), "alogpMax": safe_round(num["alogp_max"]),
            "qedMin": safe_round(num["qed_min"]), "qedMax": safe_round(num["qed_max"]),
            "ro5Min": num["ro5_min"], "ro5Max": num["ro5_max"],
            "tpsaMin": safe_round(num["tpsa_min"]), "tpsaMax": safe_round(num["tpsa_max"]),
            "formalChargeMin": num["fc_min"], "formalChargeMax": num["fc_max"],
            "chemSuperClass": split_and_dedup(cat["chem_super"]),
            "chemClass": split_and_dedup(cat["chem_class"]),
            "chemSubclass": split_and_dedup(cat["chem_sub"]),
            "directParent": split_and_dedup(cat["direct_parent"]),
            "npPathway": split_and_dedup(cat["np_pathway"]),
            "npSuperClass": split_and_dedup(cat["np_super"]),
            "npClass": split_and_dedup(cat["np_class"]),
            "organism": split_and_dedup(cat["organism"]),
        }
        payload = json.dumps(data, default=float).encode("utf-8")
        write_raw_and_gz("bounds.json", payload)
        print(f"     Done in {time.perf_counter() - t0:.2f}s")
    finally:
        release_db_conn(conn)


def bake_centroids():
    print("[3/5] Baking centroids.msgpack...")
    t0 = time.perf_counter()
    conn = get_db_conn()
    try:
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
                "density": float(r["density"]) if r["density"] is not None else 0.0,
            })

        packed = msgpack.packb({"centroids": results}, use_bin_type=True)
        write_raw_and_gz("centroids.msgpack", packed)
        print(f"     Done ({len(results):,} centroids) in {time.perf_counter() - t0:.2f}s")
    finally:
        release_db_conn(conn)


def bake_singletons():
    print("[4/5] Baking singletons.bin...")
    t0 = time.perf_counter()
    conn = get_db_conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT
                cs.cluster_id,
                mc.x_global, mc.y_global, mc.z_global,
                SUBSTRING(cml.tier_2_colors FROM 1 FOR 12) AS rgb_bytes
            FROM cluster_statistics cs
            JOIN compound_master mc ON cs.cluster_id = mc."Cluster Assignment"
            LEFT JOIN cluster_meshes_lod cml ON cs.cluster_id = cml.cluster_id
            WHERE cs.total_compounds = 1
              AND mc.x_global IS NOT NULL;
        """)
        rows = cur.fetchall()
        cur.close()

        chunks = []
        for row in rows:
            c_id = int(row["cluster_id"])
            x, y, z = row["x_global"], row["y_global"], row["z_global"]
            c_bytes = row["rgb_bytes"]
            if c_bytes and len(c_bytes) == 12:
                r, g, b = struct.unpack("<fff", bytes(c_bytes))
            else:
                r, g, b = 0.5, 0.5, 0.5
            chunks.append(struct.pack("<Iffffff", c_id, x, y, z, r, g, b))

        write_raw_and_gz("singletons.bin", b"".join(chunks))
        print(f"     Done ({len(rows):,} singletons) in {time.perf_counter() - t0:.2f}s")
    finally:
        release_db_conn(conn)


def bake_global_meshes_tier2():
    print("[5/5] Baking region_meshes_global_tier2.bin (streaming to disk)...")
    t0 = time.perf_counter()
    raw_path = os.path.join(CACHE_DIR, "region_meshes_global_tier2.bin")
    gz_path = raw_path + ".gz"

    conn = get_db_conn()
    cur = None
    try:
        cur = conn.cursor(name="prebake_tier2_meshes", cursor_factory=psycopg2.extensions.cursor)
        cur.itersize = 2000
        cur.execute("""
            SELECT cml.cluster_id, cml.tier_2_vertices, cml.tier_2_faces,
                   cml.tier_2_normals, cml.tier_2_colors
            FROM cluster_meshes_lod cml
            JOIN cluster_statistics cs ON cml.cluster_id = cs.cluster_id
            WHERE cml.tier_2_vertices IS NOT NULL
              AND cs.total_compounds > 1
            LIMIT 500000;
        """)

        mesh_count = 0
        with open(raw_path, "wb") as f:
            f.write(struct.pack("<I", 0))  # Placeholder for mesh count

            while True:
                batch = cur.fetchmany(2000)
                if not batch:
                    break
                for c_id, v, fa, n, c in batch:
                    v_bytes = pad_bytes(bytes(v) if v else b"")
                    f_bytes = pad_bytes(bytes(fa) if fa else b"")
                    n_bytes = pad_bytes(bytes(n) if n else b"")
                    c_bytes = pad_bytes(bytes(c) if c else b"")

                    f.write(struct.pack("<IIIII", int(c_id), len(v_bytes), len(f_bytes), len(n_bytes), len(c_bytes)))
                    if v_bytes: f.write(v_bytes)
                    if f_bytes: f.write(f_bytes)
                    if n_bytes: f.write(n_bytes)
                    if c_bytes: f.write(c_bytes)
                    mesh_count += 1

            # Patch exact mesh count at byte 0
            f.seek(0)
            f.write(struct.pack("<I", mesh_count))

        print(f"     Compressing {mesh_count:,} meshes to .gz (this takes ~15-30s)...")
        with open(raw_path, "rb") as f_in, gzip.open(gz_path, "wb", compresslevel=6) as f_out:
            shutil.copyfileobj(f_in, f_out, length=4 * 1024 * 1024)

        raw_mb = os.path.getsize(raw_path) / (1024 * 1024)
        gz_mb = os.path.getsize(gz_path) / (1024 * 1024)
        print(f"  -> Saved region_meshes_global_tier2.bin: {raw_mb:.2f} MB raw | {gz_mb:.2f} MB gzipped")
        print(f"     Done in {time.perf_counter() - t0:.2f}s")
    finally:
        if cur:
            cur.close()
        conn.rollback()
        release_db_conn(conn)


if __name__ == "__main__":
    os.makedirs(CACHE_DIR, exist_ok=True)
    t_all = time.perf_counter()
    try:
        bake_initial_view()
        bake_search_bounds()
        bake_centroids()
        bake_singletons()
        bake_global_meshes_tier2()
        print(f"\nAll 5 static caches built in {time.perf_counter() - t_all:.2f}s -> {CACHE_DIR}")
    finally:
        db_pool.closeall()