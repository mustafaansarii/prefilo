import { describe, expect, it } from 'vitest';
import { parseProfileFromText } from '../services/cv-parser';
import { emptyProfile } from '../types/profile';

const resumeText = `Alex Morgan
Software Engineer | Full-Stack Development
Phone +1 555 010 0199   Email alex.morgan@example.com   LINKEDIN linkedin.com/in/alexmorgan   Github github.com/alexmorgan

SUMMARY
Software Engineer with 5+ years of experience building scalable backend systems, full-stack applications and API integrations. Skilled in Java, Spring Boot and REST APIs.

EXPERIENCE
Senior Software Engineer    Mar 2022 – Present
Acme Corp    Austin, TX, USA
• Designed and built a multi-tenant order integration service connecting ordering platforms to POS systems.
• Built a plug-in adapter architecture behind a single contract.

Software Engineer    Jun 2019 – Feb 2022
Beta Labs    Austin, TX, USA
• Owned API security and multi-tenant database isolation for a consent management platform.

EDUCATION
Bachelor of Science in Computer Science    2014 – 2018
State University    Austin, TX
GPA: 3.8/4.0

SKILLS
Programming Languages
Java, Python, TypeScript, SQL
Backend & Frameworks
Spring Boot, Spring AI, Microservices, REST APIs, Node.js

PROJECTS
TaskFlow – Project Management Platform   External-Link-Alt Live
Spring Boot, React, PostgreSQL, Spring AI, Docker, GitHub Actions
• Architected a full-stack project management platform with secure authentication.

KEY ACHIEVEMENTS
Open Source Contributions
Contributed 50+ pull requests to open-source projects.`;

describe('parseProfileFromText', () => {
  const result = parseProfileFromText(resumeText, emptyProfile());
  const profile = result.profile;

  it('extracts contact details', () => {
    expect(profile.contact.fullName).toBe('Alex Morgan');
    expect(profile.contact.email).toBe('alex.morgan@example.com');
    expect(profile.contact.phone).toContain('555 010 0199');
    expect(profile.contact.linkedin).toContain('linkedin.com/in/alexmorgan');
    expect(profile.contact.github).toContain('github.com/alexmorgan');
    expect(profile.contact.headline).toContain('Software Engineer');
  });

  it('extracts experience with dates and bullets', () => {
    expect(profile.experience).toHaveLength(2);
    expect(profile.experience[0]?.company).toBe('Acme Corp');
    expect(profile.experience[0]?.title).toBe('Senior Software Engineer');
    expect(profile.experience[0]?.startDate).toBe('2022-03');
    expect(profile.experience[0]?.current).toBe(true);
    expect(profile.experience[0]?.description).toContain('multi-tenant order integration');
    expect(profile.experience[1]?.company).toBe('Beta Labs');
  });

  it('extracts education, skills, projects and highlights', () => {
    expect(profile.education[0]?.degree).toContain('Bachelor');
    expect(profile.education[0]?.school).toContain('State University');
    expect(profile.education[0]?.details).toContain('3.8');
    expect(profile.skills).toContain('Java');
    expect(profile.skills).toContain('Spring Boot');
    expect(profile.skills).not.toContain('Programming Languages');
    expect(profile.projects[0]?.name).toContain('TaskFlow');
    expect(profile.projects[0]?.technologies).toContain('PostgreSQL');
    expect(profile.highlights.join(' ')).toContain('50+ pull requests');
    expect(profile.totalExperience).toBe('5+ years');
  });

  it('warns when a section is missing', () => {
    const sparse = parseProfileFromText('Jane Doe\njane@example.com');
    expect(sparse.warnings.some((warning) => warning.section === 'experience')).toBe(true);
  });

  it('preserves manual values the CV does not mention', () => {
    const base = emptyProfile();
    base.preferences.noticePeriod = '30 days';
    base.contact.portfolio = 'jane.dev';
    const merged = parseProfileFromText(resumeText, base).profile;
    expect(merged.preferences.noticePeriod).toBe('30 days');
    expect(merged.contact.portfolio).toBe('jane.dev');
  });
});
