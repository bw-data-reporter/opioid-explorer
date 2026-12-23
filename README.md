# Michigan Opioid Settlement Funds: Local Received vs. Expended

Interactive explorer for how much each Michigan local government has received and spent from opioid settlement funds. Plain HTML/CSS/JavaScript with no build step, no dependencies and no external requests.

## Test it in VS Code
1. Unzip and open the folder in VS Code (**File > Open Folder**).
2. Install the recommended **Live Server** extension (VS Code will prompt you).
3. Right-click `index.html` > **Open with Live Server**. (Double-clicking `index.html` also works, since data is in `data.js` rather than fetched.)

Or from a terminal: `python -m http.server 5500`, then open http://localhost:5500.

## Deploy to GitHub Pages
```bash
git init
git add .
git commit -m "Opioid settlement explorer"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```
Then, in the repo, either:
- **Settings > Pages > Source: Deploy from a branch**, branch `main`, folder `/ (root)`; or
- **Settings > Pages > Source: GitHub Actions** (uses `.github/workflows/pages.yml`).

Site URL: `https://<you>.github.io/<repo>/`. To embed in WordPress, use an iframe pointing at that URL.

## Update the data
Replace the workbook in `data/` (or pass a path), then:
```bash
pip install openpyxl
python scripts/build_data.py data/your_workbook.xlsx
```
Commit and push the regenerated `data.js`.

## Data handling notes
- Records: 279 subdivisions. Dollar amounts are rounded to the cent.
- **Default view = rows visible in the source workbook** (248 records; $212,415,337.34 received, $33,765,364.62 expended), so totals reconcile with cell D4/E4 in the workbook.
- The 31 rows hidden in the workbook can be shown with the Reporting status filters: 18 "Information needs follow up" (many show expended > received) and 13 non-participating, reallocated, no allocation, or missing payment instructions.
- "No data reported" (36 visible records) is not $0 spent.
- % spent = expended ÷ received. It is blank when received is 0 or missing (e.g., Shelby Charter Township shows $625,683 expended against $0 received, and is in the follow-up group).
- Entities spanning multiple counties (e.g., Lansing City) match any listed county in the County filter, and are grouped as "Multi-county" in the By county view.
- Type (County/City/Township/Village/Other) is derived from the name.
- Shareable: filters are stored in the URL hash.

## Files
`index.html` · `styles.css` · `app.js` · `data.js` (generated) · `scripts/build_data.py` · `data/` (source workbook)
