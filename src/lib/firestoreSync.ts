import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { AIAgentConfig, Contact, WhatsAppTemplate } from '../types';

// Validation constants synchronized verbatim with firebase-blueprint.json
export const BP_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  displayNameMax: 100,
  workspaceNameMax: 120,
  photoUrlMax: 500,
  emailMax: 254,
  contactNameMax: 120,
  phoneMax: 20,
  phonePattern: /^\+?[0-9\s\-()]{7,20}$/,
  notesMax: 1000,
  tagsMaxCount: 10,
  tagItemMaxLen: 40,
  templateNameMax: 100,
  templateNamePattern: /^[a-z0-9_]+$/,
  templateLangMax: 16,
  templateContentMax: 1024,
  systemPromptMax: 4000,
  greetingMax: 500,
  handoffMaxCount: 10,
  handoffItemMaxLen: 40,
} as const;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, BP_LIMITS.idMax);
  if (cleaned.length >= 1 && BP_LIMITS.idPattern.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function truncate(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function sanitizeTags(tags: string[], maxCount: number, maxLen: number): string[] {
  return tags
    .map((t) => t.trim().slice(0, maxLen))
    .filter((t) => t.length > 0)
    .slice(0, maxCount);
}

function sanitizePhone(raw: string): string | null {
  const trimmed = raw.trim().slice(0, BP_LIMITS.phoneMax);
  if (BP_LIMITS.phonePattern.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '').slice(0, 15);
  if (digits.length >= 7) return `+${digits}`;
  return null;
}

function sanitizeTemplateName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, BP_LIMITS.templateNameMax);
  return cleaned || `template_${Date.now()}`;
}

export interface CloudSyncSummary {
  contactsCount: number;
  templatesCount: number;
  aiConfigSynced: boolean;
  syncedAt: string;
}

export async function ensureFirebaseUserProfile(
  user: FirebaseUser,
  workspaceName = 'WA Cloud Workspace'
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Please verify your Google email address before syncing to Firebase.');
  }

  const uid = user.uid;
  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    const profileRef = doc(db, 'users', uid);
    const existingProfile = await getDoc(profileRef);
    const displayName = truncate(user.displayName || user.email?.split('@')[0] || 'User', BP_LIMITS.displayNameMax);
    const safeWorkspace = truncate(workspaceName || 'WA Cloud Workspace', BP_LIMITS.workspaceNameMax);
    const safePhoto =
      user.photoURL && user.photoURL.startsWith('https://')
        ? user.photoURL.slice(0, BP_LIMITS.photoUrlMax)
        : '';

    if (!existingProfile.exists()) {
      const batch = writeBatch(db);
      const profileData: Record<string, unknown> = {
        ownerId: uid,
        displayName,
        workspaceName: safeWorkspace,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safePhoto) profileData.photoUrl = safePhoto;

      batch.set(profileRef, profileData);
      if (user.email) {
        batch.set(doc(db, 'users', uid, 'private', 'info'), {
          ownerId: uid,
          email: truncate(user.email, BP_LIMITS.emailMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else {
      const updateData: Record<string, unknown> = {
        displayName,
        workspaceName: safeWorkspace,
        updatedAt: serverTimestamp(),
      };
      if (safePhoto) updateData.photoUrl = safePhoto;
      await setDoc(profileRef, updateData, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath}`);
  }
}

export async function backupWorkspaceToFirestore(params: {
  user: FirebaseUser;
  workspaceName: string;
  contacts: Contact[];
  templates: WhatsAppTemplate[];
  aiConfig: AIAgentConfig | null;
}): Promise<CloudSyncSummary> {
  const { user, workspaceName, contacts, templates, aiConfig } = params;
  await ensureFirebaseUserProfile(user, workspaceName);
  const uid = user.uid;

  let contactsCount = 0;
  let templatesCount = 0;
  let aiConfigSynced = false;

  // Backup contacts (up to 100 per sync to stay quota-efficient)
  const contactSubset = contacts.slice(0, 100);
  if (contactSubset.length > 0) {
    const path = `users/${uid}/contacts`;
    try {
      const existingSnap = await getDocs(
        query(collection(db, path), where('ownerId', '==', uid), limit(100))
      );
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const batch = writeBatch(db);

      for (const c of contactSubset) {
        const safePhone = sanitizePhone(c.phone);
        if (!safePhone) continue;
        const id = sanitizeId(c.id, 'c');
        const ref = doc(db, path, id);
        const safeTags = sanitizeTags(c.tags || [], BP_LIMITS.tagsMaxCount, BP_LIMITS.tagItemMaxLen);
        const safeName = truncate(c.name || safePhone, BP_LIMITS.contactNameMax);
        const safeNotes = truncate(c.notes || '', BP_LIMITS.notesMax);

        if (existingIds.has(id)) {
          batch.update(ref, {
            name: safeName,
            phone: safePhone,
            tags: safeTags,
            optedOut: Boolean(c.optedOut),
            notes: safeNotes,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ownerId: uid,
            name: safeName,
            phone: safePhone,
            tags: safeTags,
            optedOut: Boolean(c.optedOut),
            notes: safeNotes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        contactsCount += 1;
      }

      if (contactsCount > 0) {
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // Backup templates (up to 100)
  const tplSubset = templates.slice(0, 100);
  if (tplSubset.length > 0) {
    const path = `users/${uid}/templates`;
    try {
      const existingSnap = await getDocs(
        query(collection(db, path), where('ownerId', '==', uid), limit(100))
      );
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const batch = writeBatch(db);

      for (const t of tplSubset) {
        const id = sanitizeId(t.id, 'tpl');
        const ref = doc(db, path, id);
        const safeName = sanitizeTemplateName(t.name);
        const safeCategory = ['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(t.category)
          ? t.category
          : 'UTILITY';
        const safeStatus = ['APPROVED', 'PENDING', 'REJECTED'].includes(t.status)
          ? t.status
          : 'PENDING';
        const safeLang = sanitizeId(t.language || 'en_US', 'en').slice(0, BP_LIMITS.templateLangMax);
        const safeContent = truncate(t.content || 'Template body', BP_LIMITS.templateContentMax);

        if (existingIds.has(id)) {
          batch.update(ref, {
            name: safeName,
            category: safeCategory,
            language: safeLang,
            status: safeStatus,
            content: safeContent,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ownerId: uid,
            name: safeName,
            category: safeCategory,
            language: safeLang,
            status: safeStatus,
            content: safeContent,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        templatesCount += 1;
      }

      if (templatesCount > 0) {
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // Backup AI config
  if (aiConfig) {
    const path = `users/${uid}/aiConfig/default`;
    try {
      const ref = doc(db, 'users', uid, 'aiConfig', 'default');
      const existingAi = await getDoc(ref);
      const payload = {
        enabled: Boolean(aiConfig.enabled),
        systemPrompt: truncate(aiConfig.systemPrompt || '', BP_LIMITS.systemPromptMax),
        greetingMessage: truncate(aiConfig.greetingMessage || '', BP_LIMITS.greetingMax),
        handoffKeywords: sanitizeTags(
          aiConfig.handoffKeywords || [],
          BP_LIMITS.handoffMaxCount,
          BP_LIMITS.handoffItemMaxLen
        ),
        updatedAt: serverTimestamp(),
      };
      if (existingAi.exists()) {
        await setDoc(ref, payload, { merge: true });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      aiConfigSynced = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return {
    contactsCount,
    templatesCount,
    aiConfigSynced,
    syncedAt: new Date().toISOString(),
  };
}

export async function fetchCloudBackupCounts(user: FirebaseUser): Promise<{
  contacts: Array<{
    name: string;
    phone: string;
    tags: string[];
    optedOut: boolean;
    notes: string;
  }>;
  templates: Array<{
    name: string;
    category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
    language: string;
    status: 'APPROVED' | 'PENDING' | 'REJECTED';
    content: string;
  }>;
  aiConfig: {
    enabled: boolean;
    systemPrompt: string;
    greetingMessage: string;
    handoffKeywords: string[];
  } | null;
}> {
  const uid = user.uid;
  const contactsPath = `users/${uid}/contacts`;
  const templatesPath = `users/${uid}/templates`;
  const aiPath = `users/${uid}/aiConfig/default`;

  try {
    const [contactsSnap, templatesSnap, aiSnap] = await Promise.all([
      getDocs(query(collection(db, contactsPath), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, templatesPath), where('ownerId', '==', uid), limit(100))),
      getDoc(doc(db, 'users', uid, 'aiConfig', 'default')),
    ]);

    const contacts = contactsSnap.docs.map((d) => {
      const data = d.data();
      return {
        name: String(data.name || ''),
        phone: String(data.phone || ''),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        optedOut: Boolean(data.optedOut),
        notes: String(data.notes || ''),
      };
    });

    const templates = templatesSnap.docs.map((d) => {
      const data = d.data();
      return {
        name: String(data.name || ''),
        category: (data.category || 'UTILITY') as 'MARKETING' | 'UTILITY' | 'AUTHENTICATION',
        language: String(data.language || 'en_US'),
        status: (data.status || 'PENDING') as 'APPROVED' | 'PENDING' | 'REJECTED',
        content: String(data.content || ''),
      };
    });

    const aiConfig = aiSnap.exists()
      ? {
          enabled: Boolean(aiSnap.data().enabled),
          systemPrompt: String(aiSnap.data().systemPrompt || ''),
          greetingMessage: String(aiSnap.data().greetingMessage || ''),
          handoffKeywords: Array.isArray(aiSnap.data().handoffKeywords)
            ? aiSnap.data().handoffKeywords.map(String)
            : [],
        }
      : null;

    return { contacts, templates, aiConfig };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${contactsPath} | ${templatesPath} | ${aiPath}`);
  }
}
