import { renderStylized, type StylizedTemplate } from "../lib/render-stylized";
import { getOrScrapeSchool } from "../lib/schools";

async function main() {
  const chicago = await getOrScrapeSchool({ name: "University of Chicago" });
  const asu = await getOrScrapeSchool({ name: "Arizona State University" });

  console.log("UChicago resolved:", {
    hero: chicago.heroImageUrl,
    logo: chicago.logoUrl,
  });
  console.log("ASU resolved:", {
    hero: asu.heroImageUrl,
    logo: asu.logoUrl,
  });

  const slides: StylizedTemplate[] = [
    {
      kind: "hook",
      title: "Will You Get Off These **Waitlists**?",
      subtitle: "Swipe to see your chances →",
    },
    {
      kind: "stat_card",
      school: chicago,
      subline: "*Stats do not reflect the current admissions cycle*",
    },
    {
      kind: "list",
      title: "Scholarships for High School Students",
      items: [
        "Daniel G. Calugar Academic Achievement Scholarship — $10,000",
        "Washington State essay-based merit scholarship",
        "Bill of Rights Institute — constitutional scholarship",
      ],
    },
    {
      kind: "image_text",
      school: asu,
      heading: "Arizona State **University**",
      lines: [
        "Transfer Deadline: Rolling",
        "Transfer Acceptance Rate: 90.6%",
        "Minimum GPA: 2.0 (AZ) / 2.5 (Non-residents)",
      ],
    },
  ];

  const out = await renderStylized({
    slides,
    outDir: "/tmp/sma-test-render",
    mediaCacheDir: "/tmp/sma-test-render/cache",
  });
  console.log(JSON.stringify(out, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
