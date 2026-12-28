import type { CaseStudy } from './types'

export const jumpFinance: CaseStudy = {
  slug: 'jump-finance',
  pageTitle: "Ventura- Saulo's Design Portfolio",
  coverAlt: 'Jump Finance app screens on a lavender background: academic dashboard, GPA dashboard, course registration and assignments',
  problem:
    'Students relied on an interface that lacked user research, clear course availability, and meaningful academic progress insights. This made it difficult to filter courses, understand GPA trends, and navigate dense academic information with confidence.',
  solution:
    'We redesigned the academic planning experience around full-screen course filtering, status-forward course cards, and a goal-oriented GPA dashboard. Together, these features gave students clearer visibility into course availability, more context while building their schedules, and a better way to understand and track their academic progress.',
  timeframe: '12 Weeks',
  tools: 'Figma, ChatGPT, Readdy AI',
  body: [
    {
      type: 'paragraph',
      text: 'Jump Finance supports students in West Africa with financial literacy and academic tools. After a semester with my team, I initiated this redesign independently, with collaboration of my former team down the road. This project ended with the redesign of the the Grades section, course registration, and academic planning.',
    },
    {
      type: 'video',
      src: '/media/jump/demo.mp4',
      label: 'Jump Finance screens drifting diagonally across a dark background',
      width: 720,
      height: 540,
    },

    { type: 'heading', level: 3, text: 'Solution:' },
    { type: 'paragraph', text: <strong>Full-screen filtering + schedule integration.</strong> },
    {
      type: 'image',
      src: '/media/jump/filtering.png',
      alt: 'Four phone screens of course filtering: the empty state, filter by major, a clock dial for class time, and form of instruction',
      width: 1920,
      height: 1080,
    },
    {
      type: 'paragraph',
      text: (
        <>
          <strong>Status-forward course cards.</strong> Degree progress updates in real time. Embedded schedule preview that updates
          as courses are added.
        </>
      ),
      blankBefore: 1,
    },
    {
      type: 'image',
      src: '/media/jump/course-cards.png',
      alt: 'Four phone screens: course cards with available, added and conflict statuses, a schedule preview, and degree progress at 85%',
      width: 1920,
      height: 1080,
    },
    {
      type: 'paragraph',
      text: (
        <>
          <strong>Goal-oriented GPA dashboard.</strong> Tappable GPA widget expanding into trend lines, term comparisons, goal
          tracking, and per-course breakdowns. Missing assignments and upcoming deadlines surfaced at a glance.
        </>
      ),
      blankBefore: 1,
    },
    {
      type: 'image',
      src: '/media/jump/gpa-dashboard.png',
      alt: 'Four phone screens: the dashboard with a GPA gauge, the GPA dashboard with a goal, a course overview and an assignment page',
      width: 1920,
      height: 1080,
    },

    { type: 'heading', level: 2, text: 'Fall 2024: Version 1' },
    {
      type: 'paragraph',
      text: 'Jump Finance began as a semester-long team project. We designed the first academic experience for course registration, scheduling, grades, and GPA tracking.',
    },
    {
      type: 'paragraph',
      text: 'The foundation was strong, but several decisions were made without direct student research. Key issues included hidden filter context, unclear course status, disconnected registration and scheduling, a static GPA view, and weak information hierarchy.',
      blankAfter: 1,
    },
    {
      type: 'image',
      src: '/media/jump/version-1.png',
      alt: 'First version of the app: course registration, a filter pop-up covering the results, and a grades page with a static 88.7 score',
      width: 2071,
      height: 1116,
    },
    { type: 'spacer' },
    {
      type: 'paragraph',
      text: 'After the semester, I revisited the product independently and redesigned it around student research. Following six student interviews, I mapped a revised flow connecting the dashboard, course planning, schedule decisions, and goal-based GPA tracking while keeping critical academic context visible throughout the experience.',
    },
    {
      type: 'image',
      src: '/media/jump/user-flow.png',
      alt: 'Revised user flow from the student dashboard into two paths, integrated course planning and goal-oriented grades, and their outcomes',
      width: 2820,
      height: 2042,
    },

    { type: 'heading', level: 1, text: 'Research Takeaways' },
    {
      type: 'list',
      items: [
        {
          lead: 'Filters needed to stay visible.',
          text: 'Students struggled to remember selections after closing the filter modal.',
        },
        {
          lead: 'Course status needed to be scannable.',
          text: 'Availability, conflicts, and degree progress belonged directly on course cards',
        },
        {
          lead: 'Registration and scheduling needed to work together.',
          text: 'Students often referenced screenshots or separate schedules while registering.',
        },
        {
          lead: 'GPA needed to support goals.',
          text: 'Students wanted trends and progress toward a target, not just a number.',
        },
        {
          lead: 'Academic data needed clearer hierarchy.',
          text: 'The interface needed stronger spacing, typography, and selective color',
        },
      ],
    },
    { type: 'spacer' },
    {
      type: 'paragraph',
      text: 'I explored multiple layouts for the course-registration cards, testing different ways to organize filters, course results, status information. The top card design was chosen because it combined the strongest ideas from the cards at the bottom of the image into a clearer hierarchy. Although the lower concepts were not selected, they revealed which arrangements created unnecessary complexity and which elements supported a clean registration experience.',
    },
    {
      type: 'image',
      src: '/media/jump/card-explorations.png',
      alt: 'Course card explorations: the final version with labeled add, remove and waitlist buttons above three earlier versions',
      width: 2062,
      height: 1281,
    },
    {
      type: 'paragraph',
      text: (
        <>
          Scheduling Interaction explorations. A <strong>clock-dial time selector</strong> came from students describing availability
          spatially, such as “I have a gap between 10 and 12.” Testing with three participants showed an increased user satisfaction
          score of 20%.
        </>
      ),
      blankBefore: 1,
    },
    {
      type: 'image',
      src: '/media/jump/clock-explorations.png',
      alt: 'Clock-dial time selector: the final blue dial above twelve earlier variations in white, blue and orange',
      width: 1248,
      height: 1281,
    },

    { type: 'heading', level: 2, text: 'Impact' },
    {
      type: 'paragraph',
      text: (
        <>
          Testing with <strong>5 students</strong> showed clear improvements across the core registration experience. Course filtering
          time dropped from <strong>94 to 38 seconds</strong>, schedule verification required{' '}
          <strong>50% fewer page navigations</strong>, and the System Usability Scale score increased from <strong>41 to 82</strong>.
        </>
      ),
    },
    { type: 'heading', level: 2, text: 'Reflection' },
    {
      type: 'paragraph',
      text: 'Revisiting Jump Finance taught me to design around research rather than assumptions. I became more intentional about connecting flows, simplifying visual hierarchy, and using AI-assisted tools to iterate faster.',
    },
  ],
  gallery: [
    {
      src: '/media/jump/filters-loop.gif',
      alt: 'Looping demo of the course filters on a phone, picking a weekday and dragging the clock dial to set class time',
      width: 720,
      height: 540,
    },
  ],
}
