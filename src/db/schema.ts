import { relations } from 'drizzle-orm';
import {
  bigint,
  customType,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const schemaMigrations = pgTable('_schema_migrations', {
  id: text('id').primaryKey(),
  appliedAt: bigint('applied_at', { mode: 'number' }).notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const adminUsers = pgTable('admin_users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  firebaseUid: text('firebase_uid').unique(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    adminUserId: text('admin_user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    csrfToken: text('csrf_token').notNull(),
    expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_sessions_admin_user').on(table.adminUserId),
    index('idx_sessions_expires_at').on(table.expiresAt),
  ]
);

export const aboutContent = pgTable('about_content', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  professionalTitle: text('professional_title').notNull(),
  secondaryPositioning: text('secondary_positioning').notNull(),
  education: text('education').notNull(),
  college: text('college').notNull(),
  location: text('location').notNull(),
  email: text('email').notNull(),
  githubUrl: text('github_url').notNull(),
  githubUsername: text('github_username').notNull(),
  linkedinUrl: text('linkedin_url').notNull(),
  heroTagline: text('hero_tagline').notNull(),
  aboutHeading: text('about_heading').notNull(),
  shortBio: text('short_bio').notNull(),
  personalPhilosophy: text('personal_philosophy').notNull(),
  secondaryDescription: text('secondary_description').notNull(),
  portraitUrl: text('portrait_url').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    fullName: text('full_name'),
    shortDescription: text('short_description').notNull(),
    fullDescription: text('full_description').notNull(),
    category: text('category').notNull(),
    categoryLabel: text('category_label').notNull(),
    technologiesJson: text('technologies_json').notNull(),
    coverImageUrl: text('cover_image_url').notNull(),
    githubUrl: text('github_url'),
    liveUrl: text('live_url'),
    statusLabel: text('status_label').notNull(),
    featured: integer('featured').notNull().default(0),
    isPublished: integer('is_published').notNull().default(1),
    displayOrder: integer('display_order').notNull().default(0),
    projectDate: text('project_date'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_projects_published_order').on(
      table.isPublished,
      table.displayOrder
    ),
    index('idx_projects_category').on(table.category),
  ]
);

export const projectImages = pgTable(
  'project_images',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    imageUrl: text('image_url').notNull(),
    caption: text('caption').notNull(),
    displayOrder: integer('display_order').notNull().default(0),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('idx_project_images_project').on(table.projectId)]
);

export const roadmapChapters = pgTable(
  'roadmap_chapters',
  {
    id: text('id').primaryKey(),
    chapterNumber: text('chapter_number').notNull(),
    title: text('title').notNull(),
    shortDescription: text('short_description').notNull(),
    detailedDescription: text('detailed_description').notNull(),
    status: text('status').notNull(),
    timeframe: text('timeframe'),
    displayOrder: integer('display_order').notNull().default(0),
    isPublished: integer('is_published').notNull().default(1),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('idx_roadmap_chapters_order').on(table.displayOrder)]
);

export const roadmapMilestones = pgTable(
  'roadmap_milestones',
  {
    id: text('id').primaryKey(),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => roadmapChapters.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    technologiesJson: text('technologies_json').notNull().default('[]'),
    status: text('status').notNull().default('Upcoming'),
    timeframe: text('timeframe'),
    displayOrder: integer('display_order').notNull().default(0),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('idx_roadmap_milestones_chapter').on(table.chapterId)]
);

export const resumeRoles = pgTable(
  'resume_roles',
  {
    id: text('id').primaryKey(),
    roleName: text('role_name').notNull(),
    shortDescription: text('short_description'),
    isPublished: integer('is_published').notNull().default(1),
    displayOrder: integer('display_order').notNull().default(0),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_resume_roles_published_order').on(
      table.isPublished,
      table.displayOrder
    ),
  ]
);

export const resumeFiles = pgTable(
  'resume_files',
  {
    id: text('id').primaryKey(),
    roleId: text('role_id')
      .notNull()
      .references(() => resumeRoles.id, { onDelete: 'cascade' }),
    originalFilename: text('original_filename').notNull(),
    storageKey: text('storage_key').notNull(),
    storageProvider: text('storage_provider').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    isActive: integer('is_active').notNull().default(1),
    uploadedAt: bigint('uploaded_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_resume_files_role_active').on(table.roleId, table.isActive),
  ]
);

export const contactMessages = pgTable(
  'contact_messages',
  {
    id: text('id').primaryKey(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    organization: text('organization'),
    subject: text('subject'),
    message: text('message').notNull(),
    isRead: integer('is_read').notNull().default(0),
    ipHash: text('ip_hash'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_contact_messages_read_created').on(
      table.isRead,
      table.createdAt
    ),
  ]
);

export const storedObjects = pgTable('stored_objects', {
  storageKey: text('storage_key').primaryKey(),
  bucketType: text('bucket_type').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  originalFilename: text('original_filename').notNull(),
  data: bytea('data').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const githubRepositorySelections = pgTable(
  'github_repository_selections',
  {
    id: text('id').primaryKey(),
    githubRepoId: bigint('github_repo_id', { mode: 'number' })
      .notNull()
      .unique(),
    repositoryName: text('repository_name').notNull(),
    fullName: text('full_name').notNull(),
    repositoryUrl: text('repository_url').notNull(),
    defaultDescription: text('default_description'),
    descriptionOverride: text('description_override'),
    language: text('language'),
    starsCount: integer('stars_count').notNull().default(0),
    forksCount: integer('forks_count').notNull().default(0),
    isArchived: integer('is_archived').notNull().default(0),
    visibility: text('visibility').notNull().default('public'),
    githubUpdatedAt: text('github_updated_at').notNull(),
    isSelected: integer('is_selected').notNull().default(0),
    isVisible: integer('is_visible').notNull().default(1),
    isFeatured: integer('is_featured').notNull().default(0),
    isAvailable: integer('is_available').notNull().default(1),
    displayOrder: integer('display_order').notNull().default(0),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_github_repos_selected_order').on(
      table.isSelected,
      table.isVisible,
      table.isAvailable,
      table.displayOrder
    ),
  ]
);

export const adminUsersRelations = relations(adminUsers, ({ many }) => ({
  sessions: many(sessions),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  adminUser: one(adminUsers, {
    fields: [sessions.adminUserId],
    references: [adminUsers.id],
  }),
}));

export const projectsRelations = relations(projects, ({ many }) => ({
  images: many(projectImages),
}));

export const projectImagesRelations = relations(projectImages, ({ one }) => ({
  project: one(projects, {
    fields: [projectImages.projectId],
    references: [projects.id],
  }),
}));

export const roadmapChaptersRelations = relations(
  roadmapChapters,
  ({ many }) => ({
    milestones: many(roadmapMilestones),
  })
);

export const roadmapMilestonesRelations = relations(
  roadmapMilestones,
  ({ one }) => ({
    chapter: one(roadmapChapters, {
      fields: [roadmapMilestones.chapterId],
      references: [roadmapChapters.id],
    }),
  })
);

export const resumeRolesRelations = relations(resumeRoles, ({ many }) => ({
  files: many(resumeFiles),
}));

export const resumeFilesRelations = relations(resumeFiles, ({ one }) => ({
  role: one(resumeRoles, {
    fields: [resumeFiles.roleId],
    references: [resumeRoles.id],
  }),
}));
