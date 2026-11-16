export interface AboutContentDTO {
  id: string;
  name: string;
  professionalTitle: string;
  secondaryPositioning: string;
  education: string;
  college: string;
  location: string;
  email: string;
  githubUrl: string;
  githubUsername: string;
  linkedinUrl: string;
  heroTagline: string;
  aboutHeading: string;
  shortBio: string;
  personalPhilosophy: string;
  secondaryDescription: string;
  portraitUrl: string;
  updatedAt: number;
}

export interface ProjectScreenshotDTO {
  id: string;
  imageUrl: string;
  caption: string;
  displayOrder: number;
}

export interface PublicProjectDTO {
  id: string;
  slug: string;
  title: string;
  fullName: string | null;
  shortDescription: string;
  fullDescription: string;
  category: string;
  categoryLabel: string;
  technologies: string[];
  coverImageUrl: string;
  githubUrl: string | null;
  liveUrl: string | null;
  statusLabel: string;
  featured: boolean;
  projectDate: string | null;
  screenshots: ProjectScreenshotDTO[];
}

export interface RoadmapMilestoneDTO {
  id: string;
  title: string;
  description: string | null;
  technologies: string[];
  status: string;
  timeframe: string | null;
}

export interface PublicRoadmapChapterDTO {
  id: string;
  chapterNumber: string;
  title: string;
  shortDescription: string;
  detailedDescription: string;
  status: string;
  timeframe: string | null;
  milestones: RoadmapMilestoneDTO[];
}

export interface PublicPortfolioPayload {
  about: AboutContentDTO | null;
  projects: PublicProjectDTO[];
  roadmap: PublicRoadmapChapterDTO[];
}

export interface PublicResumeRoleDTO {
  id: string;
  roleName: string;
  shortDescription: string | null;
  originalFilename: string;
  updatedAt: number;
  viewUrl: string;
  downloadUrl: string;
}

export interface PublicGitHubRepoDTO {
  id: number;
  name: string;
  description: string | null;
  html_url: string;
  language: string | null;
  updated_at: string;
  starsCount?: number;
  forksCount?: number;
  isFeatured?: boolean;
}
