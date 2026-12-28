import type { CaseStudy } from './types'

export const buffi: CaseStudy = {
  slug: 'buffi',
  pageTitle: "Ventura- Saulo's Design Portfolio",
  coverAlt: 'Better Futures Institute logo surrounded by Transit Studio screens: charts, a load map, settings and planner metrics',
  problem:
    'VIA planners relied on fragmented tools, inconsistent forecasting methods, and manual data requests to evaluate service performance. This made it difficult to quickly access trusted data, compare service changes, and make confident planning decisions.',
  solution:
    'We designed Transit Studio, a centralized workspace that gave VIA planners direct access to forecasting, comparisons, route metrics, and key transit data. By combining a structured dashboard with Buffi’s conversational AI, planners could move between recurring analysis and open-ended questions without relying on fragmented tools or manual data requests.',
  timeframe: '10 Weeks',
  tools: 'Figma',
  body: [
    {
      type: 'paragraph',
      text: <em>*All numbers shown are mock data. Additional project details are available only during interviews due to NDA restrictions.*</em>,
      blankAfter: 1,
    },
    {
      type: 'paragraph',
      text: (
        <>
          During my internship at the Better Futures Institute, our team partnered with <strong>VIA Metropolitan Transit</strong> to
          improve how transit planners access, forecast, and compare service data.
        </>
      ),
    },
    {
      type: 'paragraph',
      text: (
        <>
          We designed <strong>Transit Studio</strong>, a centralized, dashboard-driven workspace for VIA's recurring planning tasks.
          <br />
          Instead of switching between systems or repeatedly requesting data, planners could directly access forecasting,
          comparisons, route performance, and key metrics from one place.
        </>
      ),
    },

    { type: 'heading', level: 1, text: 'The Solution', blankBefore: 1 },
    { type: 'paragraph', text: <strong>01 — Overview</strong> },
    {
      type: 'image',
      src: '/media/buffi/01-overview.png',
      alt: 'Transit Studio overview page on a laptop, with ridership trend, top routes and forecasting widgets. Caption: your planning data at a glance.',
      width: 3072,
      height: 1702,
    },
    { type: 'paragraph', text: <strong>02 — Forecasting</strong> },
    {
      type: 'image',
      src: '/media/buffi/02-forecasting.png',
      alt: 'Two forecasting screens: historical and forecasted ridership for a route, and forecasted ridership compared to actual data',
      width: 3072,
      height: 1702,
    },
    { type: 'paragraph', text: <strong>03 — Comparisons</strong> },
    {
      type: 'image',
      src: '/media/buffi/03-comparisons.png',
      alt: 'Comparison chart with selectable data cards above bars for two service periods. Caption: compare performance metrics before and after service changes per route.',
      width: 3072,
      height: 1702,
    },
    { type: 'paragraph', text: <strong>04 — Load Viewer</strong> },
    {
      type: 'image',
      src: '/media/buffi/04-load-viewer-periods.png',
      alt: 'Load Viewer showing one route on two side-by-side maps, one per service period, colored by passenger load',
      width: 3072,
      height: 1702,
    },
    {
      type: 'image',
      src: '/media/buffi/04-load-viewer-stops.png',
      alt: 'Load Viewer map with a stop hovered, showing its peak and average load in a tooltip',
      width: 3072,
      height: 1702,
    },
    {
      type: 'image',
      src: '/media/buffi/04-load-viewer-routes.png',
      alt: 'Load Viewer map with two routes placed together to compare their ridership segments',
      width: 3072,
      height: 1702,
    },
    { type: 'paragraph', text: <strong>05 — Planner Metrics</strong>, blankBefore: 4 },
    {
      type: 'image',
      src: '/media/buffi/05-planner-metrics.png',
      alt: 'Planner Metrics page with bar charts of top routes by boarding and by scheduled trips',
      width: 3072,
      height: 1702,
    },
    { type: 'paragraph', text: <strong>06 — Settings</strong> },
    {
      type: 'image',
      src: '/media/buffi/06-settings.png',
      alt: 'Collage of settings screens for data sources, GTFS management, forecasting defaults, and teams and permissions',
      width: 3072,
      height: 1702,
    },
    { type: 'spacer', size: 'h2' },
    { type: 'paragraph', text: <strong>07 — Transit Studio + Buffi</strong>, blankAfter: 1 },
    {
      type: 'image',
      src: '/media/buffi/07-ask-buffi.png',
      alt: 'Buffi chat answering a question about service levels next to the comparison chart it generated in Transit Studio',
      width: 3072,
      height: 1702,
    },
    { type: 'spacer' },

    { type: 'heading', level: 2, text: 'Research and Ideation' },
    {
      type: 'paragraph',
      text: 'Our design team interviewed VIA planners  to understand how they accessed transit data, forecasted ridership, and evaluated service changes.',
    },
    {
      type: 'image',
      src: '/media/buffi/research-affinity.png',
      alt: 'Affinity map titled Patterns and Pain Points, with planner quotes on sticky notes grouped under six findings such as no standardized forecasting method',
      width: 1167,
      height: 1150,
    },
    { type: 'spacer' },
    { type: 'paragraph', text: 'Buffi User Workflows for Ridership and Comparison' },
    {
      type: 'image',
      src: '/media/buffi/workflow-ridership.png',
      alt: 'Flowchart of the Buffi ridership workflow, from the first question through clarifying decisions to the final answer',
      width: 11856,
      height: 2848,
    },
    {
      type: 'image',
      src: '/media/buffi/workflow-comparison.png',
      alt: 'Flowchart of the Buffi comparison workflow, with decision points for refining periods and data before the result',
      width: 11856,
      height: 2848,
    },
    {
      type: 'paragraph',
      text: 'Using Lovable AI let us quickly turn our proposed Buffi flow into a working mockup, making it easier to iterate on interactions and visualize how chat and graph insights could work together.',
      blankBefore: 1,
    },
    {
      type: 'image',
      src: '/media/buffi/lovable-mockup.png',
      alt: 'Lovable mockup of Buffi: a chat about weekday ridership beside an hourly ridership area chart for three routes',
      width: 2204,
      height: 1020,
    },
    { type: 'spacer' },
    {
      type: 'paragraph',
      text: 'After much deliberation with the tech team, this is the draft prototype that we received from them before we designed our final Figma prototype.',
    },
    {
      type: 'image',
      src: '/media/buffi/tech-draft-prototype.png',
      alt: 'Draft prototype from the tech team: a Productivity tab with before and after metrics, a red and gray bar chart and a data table',
      width: 3142,
      height: 1884,
    },
    {
      type: 'paragraph',
      text: 'The tech team wanted to merge the comparison and route pages, so I explored multiple design variants that balanced user needs like viewability, customization, and visual hierarchy in different ways.',
      blankBefore: 1,
    },
    {
      type: 'image',
      src: '/media/buffi/design-variants.png',
      alt: 'Four layout variants of the comparison page, each arranging data cards and a bar chart differently',
      width: 1957,
      height: 1228,
    },
    { type: 'spacer' },
    {
      type: 'paragraph',
      text: 'In the end, our design team chose a direction similar to the bottom-left concept. Research showed that planners needed to quickly scan key information while still being able to explore specific data points, so we prioritized a layout that let them customize the graph by selecting data cards at the top',
    },
    {
      type: 'image',
      src: '/media/buffi/final-comparison.png',
      alt: 'Final comparison page: selectable data cards on top, a bar chart of two periods below, then a metrics table',
      width: 1728,
      height: 1668,
    },
    {
      type: 'image',
      src: '/media/buffi/final-buffi-chat.png',
      alt: 'Final Buffi chat with the January Service Signup Comparison open beside the conversation',
      width: 1728,
      height: 1117,
    },
    { type: 'spacer' },
    { type: 'paragraph', text: <strong>Crucial Design Takeaways from UX Research</strong> },
    {
      type: 'list',
      items: [
        {
          lead: 'Planners needed direct access to data.',
          text: 'Relying on the data team created delays and unnecessary back-and-forth, so the product needed to let planners access and work with key data themselves.',
        },
        {
          lead: 'Forecasting and follow-up comparison belonged in one workflow.',
          text: 'Planners needed to forecast future service and later evaluate whether changes worked, so both tasks needed to live in the same experience.',
        },
        {
          lead: 'The experience had to support iteration.',
          text: 'Our hypothesized flows showed planners would need to refine dates, assumptions, and visualizations rather than accept a one-shot AI response.',
        },
        {
          lead: 'Trust required visibility into the data behind the output.',
          text: 'Because existing forecasting results could feel inconsistent, planners needed clearer access to sources, inputs, and settings.',
        },
        {
          lead: 'Chat alone wasn’t efficient for recurring tasks.',
          text: 'Buffi worked well for exploration, but repeated tasks like checking forecasts, metrics, and comparisons needed a more persistent dashboard-driven interface.',
        },
      ],
    },

    { type: 'heading', level: 3, text: 'Impact' },
    {
      type: 'paragraph',
      text: 'Transit Studio was shipped to VIA Metropolitan Transit and is now being used by planners to support real-world bus route planning across San Antonio. While long-term performance data is still emerging, the project moved beyond a concept or prototype into a live planning tool used by one of the country’s largest city transit systems.',
      blankAfter: 1,
    },
    {
      type: 'image',
      src: '/media/buffi/bfi-x-via.png',
      alt: 'Better Futures Institute and VIA logos side by side on a blue gradient',
      width: 5760,
      height: 3240,
    },
    { type: 'spacer', lines: 2 },

    { type: 'heading', level: 3, text: 'Reflection' },
    {
      type: 'paragraph',
      text: 'Centralization proved more valuable than simply adding AI. The core problem was not that planners lacked an AI tool, but that their workflow was fragmented across systems, data sources, and teams.',
    },
    {
      type: 'paragraph',
      text: 'This project also showed me that conversational AI works best when it complements, rather than replaces, structured interfaces. Buffi supported exploration and open-ended questions, while Transit Studio made recurring tasks like forecasting, comparisons, and route analysis faster to access.',
    },
    {
      type: 'paragraph',
      text: 'Working in the transit-planning domain also reinforced how important domain knowledge is to product design. Understanding sign-up periods, GTFS data, forecasting, and service changes helped us design around how planners actually work.',
      blankAfter: 3,
    },
  ],
}
