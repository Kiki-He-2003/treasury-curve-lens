# Treasury Curve Lens

A quantitative finance portfolio site that reads the official U.S. Treasury daily par yield curve. It explains the current shape, identifies the drivers of a 20-observation slope change, and reprices an illustrative 10-year par bond under rate shocks.

## What is measured

- **2s10s:** (10-year par yield − 2-year par yield) × 100 basis points.
- **3m10y:** (10-year par yield − 3-month par yield) × 100 basis points.
- **20-session drivers:** changes in 2-year and 10-year yields over 20 available observations.
- **One-year percentile:** empirical rank of the latest 2s10s spread among the last 252 available observations, including the latest.
- **Bond risk:** annual coupon set to the latest 10-year par yield, 10 annual payments, $10,000 face, annual compounding. Price under yield shock is the discounted value of coupons and principal; DV01 is a symmetric ±1 bp finite difference.

Par yields are not zero-coupon rates. The site makes no forward-rate or recession-probability claim. The bond exercise is hypothetical and excludes trading frictions.

## Data and updates

`scripts/update_data.py` retrieves the current and preceding calendar year from the [Treasury XML feed](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed), validates the observations, and writes the latest 320 complete observations to `site/data/curve.json`. The GitHub Actions workflow runs on push, manually, and at 23:17 UTC each weekday. It commits the refreshed data and redeploys the site with GitHub Pages. The site displays its observation date and warns when the most recent observation is more than seven calendar days old.

## Run locally

From this directory:

```bash
python3 -m unittest discover -s tests -v
python3 scripts/update_data.py
python3 -m http.server 8000 --directory site
```

Open `http://localhost:8000`. The data fetch requires internet access. No third-party Python packages or browser build tools are needed.

## Publish

Create a **public** GitHub repository, push this directory to its `main` branch, then select **Settings → Pages → Build and deployment → Source: GitHub Actions**. Run the **Refresh Treasury data and deploy** workflow, or let the initial push run it. The Actions deployment page gives the exact public URL. For a repository named `treasury-curve-lens` under `USERNAME`, it is usually `https://USERNAME.github.io/treasury-curve-lens/`.
