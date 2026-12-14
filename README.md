# NP Centric Visualization

## Overview

Front-end and back-end scripts used to generate the NP Centric visualization. This repository covers visualization, database query, and data handling through a series of Python and React/Three.js files. It is intended to document the structure and functionality of the NP Centric visualization rather than serving as a packaged software library. If desired, the code may be used as a starting structure for visualizations using data that has previously been curated and processed using the CURgATOR and NP-Centric-Data-Prep repositories although dataset-specific alterations will most likely need to be made for proper function and final visualization.

**If implementing for your own data/dataset, please be sure to review the code and update file paths/database connection parameters at the following points.**

1. **(`api.py`):** Update PostgreSQL connection settings, table/column labels, and paths on your local machine to pre-computed binary buffers, fingerprints, or substructure libraries (all computed in the NP Centric data prep repository).
2. **(`np-frontend/src/api/api.js`):** Direct the API base URL to your active FastAPI server instance.
3. **Spatial & Rendering Scale (`np-frontend/src/components/`):** Current initial view coordinates, fog/clipping planes (`SpaceLandscape.js`), and point-picking thresholds (`SingletonBillboards.js`) are calibrated to the NP Centric dataset and may need tuning different spaces.

**Other parameters may need to be adjusted to suit your dataset, once again this repository is meant to specifically document the NP Centric database visualization.**

If you use this visualization structure or code in your research and found it useful, please cite the following article: **Add DOI/Preprint Info**

## Using Locally

If adapting to your own data, the web app can be launched using two separate terminals.

**Terminal 1:**

1. Activate npcentric environment:

```bash
conda activate npcentric
```

2. Navigate to the project folder:

```bash
cd <enter base path of the cloned repository>\NP-Centric-Visualization
```

3. Launch the application:
```bash
python -m uvicorn api:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2:**

1. Activate npcentric environment:
   
```bash
conda activate npcentric
```

2. Navigate to the frontend within the project folder:

```bash
cd <enter base path of the cloned repository>\NP-Centric-Visualization\np-frontend
```
3. start the visualization:
```bash
npm start
```

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
