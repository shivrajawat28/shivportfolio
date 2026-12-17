import type { AboutContentDTO } from '../types/portfolio.ts';

export const DEFAULT_PROFILE = {
  name: 'Shiv Rajawat',
  shortName: 'Shiv',
  title: 'AI Engineer / Applied AI Engineer',
  secondaryPositioning: 'AI/ML Developer | Generative AI | Agentic AI',
  education:
    'B.Tech Computer Science Engineering — Artificial Intelligence & Machine Learning.',
  college: 'ITS Engineering College, Greater Noida.',
  location: 'Greater Noida, Uttar Pradesh, India.',
  email: 'itsshiv801@gmail.com',
  githubUrl: 'https://github.com/shivrajawat28',
  githubUsername: 'shivrajawat28',
  linkedinUrl: 'https://www.linkedin.com/in/shiv-rajawat-aiml/',
  heroTagline:
    'an ai engineer exploring intelligence, building intelligent systems, and turning ideas into real products.',
  aboutHeading: 'About me',
  aboutPrimary:
    'Just a CS student obsessed with AI, building things, experimenting with new tech, and figuring out how intelligence actually works.\n\nLess talking. More building.',
  aboutPunchline:
    'Curiosity drives me. Engineering gives me the tools. Building gives those ideas a purpose.',
  aboutSecondary:
    'Currently exploring the world of AI engineering, one experiment at a time.',
  portraitUrl: '/assets/aistudio/instapfp_8f4f4c4e.png',
} as const;

export const DEFAULT_ABOUT: AboutContentDTO = {
  id: 'primary',
  name: DEFAULT_PROFILE.name,
  professionalTitle: DEFAULT_PROFILE.title,
  secondaryPositioning: DEFAULT_PROFILE.secondaryPositioning,
  education: DEFAULT_PROFILE.education,
  college: DEFAULT_PROFILE.college,
  location: DEFAULT_PROFILE.location,
  email: DEFAULT_PROFILE.email,
  githubUrl: DEFAULT_PROFILE.githubUrl,
  githubUsername: DEFAULT_PROFILE.githubUsername,
  linkedinUrl: DEFAULT_PROFILE.linkedinUrl,
  heroTagline: DEFAULT_PROFILE.heroTagline,
  aboutHeading: DEFAULT_PROFILE.aboutHeading,
  shortBio: DEFAULT_PROFILE.aboutPrimary,
  personalPhilosophy: DEFAULT_PROFILE.aboutPunchline,
  secondaryDescription: DEFAULT_PROFILE.aboutSecondary,
  portraitUrl: DEFAULT_PROFILE.portraitUrl,
  updatedAt: 0,
};
