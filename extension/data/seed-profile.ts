import { emptyProfile, type Profile } from '../types/profile';

/**
 * Fictional demo data so a fresh install has something to show. None of this
 * belongs to a real person: replace it in the Dashboard or clear all local data
 * before using the extension for real applications.
 */
export function seedProfile(): Profile {
  const base = emptyProfile();
  return {
    ...base,
    updatedAt: new Date().toISOString(),
    contact: {
      fullName: 'Alex Morgan',
      headline: 'Software Engineer | Full-Stack Development',
      email: 'alex.morgan@example.com',
      phone: '+1 555 010 0199',
      location: 'Austin, TX, USA',
      linkedin: 'linkedin.com/in/alexmorgan',
      github: 'github.com/alexmorgan',
      portfolio: '',
    },
    summary:
      'Software Engineer with 5+ years of experience building scalable backend systems, full-stack applications and API integrations. Skilled in Java, Spring Boot, TypeScript, SQL and cloud-native delivery.',
    highlights: [
      'Built and maintained services used by 100+ enterprise clients.',
      'Contributed 50+ pull requests to open-source projects.',
      'Mentored two junior engineers through their first production releases.',
    ],
    totalExperience: '5+ years',
    experience: [
      {
        id: 'seed-acme',
        company: 'Acme Corp',
        title: 'Senior Software Engineer',
        location: 'Austin, TX, USA',
        startDate: '2022-03',
        endDate: '',
        current: true,
        description: [
          'Designed and built a multi-tenant order integration service connecting client ordering platforms to POS systems, serving 100+ enterprise retail clients.',
          'Built a plug-in adapter architecture behind a single contract, making new integrations repeatable.',
          'Improved reliability with idempotent writes, guarded state transitions and a transactional outbox.',
        ].join('\n'),
      },
      {
        id: 'seed-beta',
        company: 'Beta Labs',
        title: 'Software Engineer',
        location: 'Austin, TX, USA',
        startDate: '2019-06',
        endDate: '2022-02',
        current: false,
        description: [
          'Owned API security and multi-tenant database isolation for a consent management platform.',
          'Built performance testing and observability tooling with k6, Prometheus and automated environment seeding.',
          'Automated CI/CD checks for API schema drift, dependency and secret scanning.',
        ].join('\n'),
      },
      {
        id: 'seed-gamma',
        company: 'Gamma Systems',
        title: 'Software Engineering Intern',
        location: 'Austin, TX, USA',
        startDate: '2018-05',
        endDate: '2018-08',
        current: false,
        description: [
          'Built internal reporting tools and automated reconciliation jobs for the finance team.',
          'Wrote unit and integration tests for a Java/Spring service.',
        ].join('\n'),
      },
    ],
    education: [
      {
        id: 'seed-education-1',
        degree: 'Bachelor of Science in Computer Science',
        school: 'State University',
        location: 'Austin, TX, USA',
        startDate: '2014',
        endDate: '2018',
        details: 'GPA: 3.8/4.0',
      },
    ],
    skills: [
      'Java', 'Python', 'TypeScript', 'SQL',
      'Spring Boot', 'Microservices', 'REST APIs', 'Node.js', 'React',
      'PostgreSQL', 'MySQL', 'MongoDB', 'Redis',
      'AWS', 'Docker', 'GitHub Actions', 'Linux', 'Git',
      'Data Structures and Algorithms', 'System Design',
    ],
    projects: [
      {
        id: 'seed-project-taskflow',
        name: 'TaskFlow — Project Management Platform',
        description: [
          'Built a full-stack project management platform with secure authentication, role-based access and real-time updates.',
          'Added automated CI/CD and integration tests for the API and web client.',
        ].join('\n'),
        technologies: 'Spring Boot, React, PostgreSQL, Docker, GitHub Actions',
        link: '',
      },
      {
        id: 'seed-project-codecollab',
        name: 'CodeCollab — Collaborative Coding Platform',
        description: [
          'Built a collaborative coding platform with a sandboxed online judge and real-time editing.',
          'Implemented OAuth2 authentication and role-based file sharing.',
        ].join('\n'),
        technologies: 'Spring Boot, WebSocket, React, PostgreSQL, Docker',
        link: '',
      },
    ],
    preferences: {
      noticePeriod: '',
      expectedSalary: '',
      currentSalary: '',
      workAuthorization: '',
      requiresSponsorship: '',
      relocation: '',
      onsite: '',
      travel: '',
      currentlyAttendingCollege: '',
    },
  };
}
