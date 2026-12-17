# Hosting cost comparison

Published examples reviewed 2026-12-12. Use USD for vendor quotes. MYR examples assume RM4.50 per USD for sensitivity only. Confirm regional availability, taxes, billing increments, minimum commitments, overages and checkout price before provisioning. No resources have been purchased.

| Option | Advertised unit | Use and trade-off |
|---|---|---|
| [DigitalOcean Basic](https://www.digitalocean.com/pricing/droplets) | USD48/month for 4 vCPU, 8 GiB, 160 GiB SSD, 5,000 GiB transfer | Starting candidate. USD96 buys the 8 vCPU, 16 GiB, 320 GiB tier |
| [AWS Lightsail](https://aws.amazon.com/lightsail/pricing/) | USD44/month for the listed 8 GB, 2 vCPU, 160 GB Linux bundle with 5 TB nominal transfer | Lower CPU allocation. Check regional transfer exceptions and address type |
| [DigitalOcean Spaces](https://www.digitalocean.com/pricing/spaces-object-storage) | USD5/month including 250 GiB and 1 TiB outbound, USD0.02 per additional GiB stored | Convenient for private masters. Price transfer overages separately |
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | Standard storage planning range USD0.015–0.0185 per GB-month across announced pricing transition | Check effective date and account tier. Include operation charges and distinguish GB from GiB |
| [Droplet backups](https://www.digitalocean.com/pricing/backups) | Percentage option adds 20% weekly or 30% daily | Host recovery layer only. Budget independent database backups separately |
| [Managed databases](https://www.digitalocean.com/pricing/managed-databases) | Small standard configurations around USD15–16 per month | Check PostgreSQL extensions, storage, standby cost and connection cap before migration |
| [GPU Droplets](https://www.digitalocean.com/pricing/gpu-droplets) | On-demand L40S USD1.57/GPU-hour, HGX H100 USD4.41/GPU-hour | Validate GPU count per machine, availability, idle billing and usable output |

[Singapore SGP1](https://docs.digitalocean.com/platform/regional-availability/) is a candidate for the Malaysian owner. Verify every product independently. A regional listing does not guarantee a particular GPU, storage product or size. Measure transfer to model endpoints as well as browser latency.

## Monthly worksheet

| Scenario | USD | Illustrative MYR |
|---|---:|---:|
| Basic + Spaces + weekly host backup | 48 + 5 + 9.60 = 62.60 | 281.70 |
| Basic + Spaces + daily host backup | 48 + 5 + 14.40 = 67.40 | 303.30 |
| Larger host + Spaces + daily host backup | 96 + 5 + 28.80 = 129.80 | 584.10 |
| Optional 10 billed L40S GPU-hours | 15.70 | 70.65 |

Add AI calls, subscriptions, tax, exchange spread, domain, independent recovery, monitoring, bandwidth overages and operating labour. Start with local metrics and an independent uptime check. External monitoring pricing remains unverified. These subtotals are insufficient for a complete production budget.

Thirty masters at 20 MiB each use 600 MiB. With 12 intermediate assets at 40 MiB per project, that rises to 15,000 MiB before backups. Track uploads, provider downloads and review previews separately. Three 20 MiB uploads per master add 1,800 MiB outbound. Measure real object lifetimes before revising the storage tier.

**Purchase gate.** Compare at least two actual regional quotes and retain dated price evidence. Block provisioning without cost approval. Reconcile first-month invoices against the worksheet and revise the model on price or workload changes.
