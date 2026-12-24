import { ApprovalPolicyMode, AssessmentEntityType } from '@prisma/client';
import { prisma } from '../../config/prisma';

export const DEFAULT_EXAM_POLICIES: Record<string, ApprovalPolicyMode> = {
  WEEKLY: ApprovalPolicyMode.DIRECT_PUBLISH,
  MOCK: ApprovalPolicyMode.DIRECT_PUBLISH,
  PRACTICE: ApprovalPolicyMode.DIRECT_PUBLISH,
  MONTHLY: ApprovalPolicyMode.OPTIONAL_APPROVAL,
  TERM: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
  FINAL: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
  MODEL: ApprovalPolicyMode.OPTIONAL_APPROVAL,
  CUSTOM: ApprovalPolicyMode.OPTIONAL_APPROVAL,
};

export const DEFAULT_ASSIGNMENT_POLICIES: Record<string, ApprovalPolicyMode> = {
  HOMEWORK: ApprovalPolicyMode.DIRECT_PUBLISH,
  WORKSHEET: ApprovalPolicyMode.DIRECT_PUBLISH,
  WRITTEN_WORK: ApprovalPolicyMode.OPTIONAL_APPROVAL,
  PRACTICAL: ApprovalPolicyMode.OPTIONAL_APPROVAL,
  PROJECT: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
  RESEARCH: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
  CUSTOM: ApprovalPolicyMode.OPTIONAL_APPROVAL,
};

export const DEFAULT_LESSON_POLICIES: Record<string, ApprovalPolicyMode> = {
  LESSON: ApprovalPolicyMode.OPTIONAL_APPROVAL,
};

function getDefaultPolicyMap(entityType: AssessmentEntityType): Record<string, ApprovalPolicyMode> {
  if (entityType === AssessmentEntityType.EXAMINATION) return DEFAULT_EXAM_POLICIES;
  if (entityType === AssessmentEntityType.LESSON) return DEFAULT_LESSON_POLICIES;
  return DEFAULT_ASSIGNMENT_POLICIES;
}

export function normalizeCategoryKey(categoryKey: string): string {
  return categoryKey.trim().toUpperCase();
}

export async function resolveApprovalPolicy(
  entityType: AssessmentEntityType,
  categoryKey: string,
): Promise<ApprovalPolicyMode> {
  const key = normalizeCategoryKey(categoryKey);
  if (typeof prisma.approvalPolicyRule?.findUnique === 'function') {
    const rule = await prisma.approvalPolicyRule.findUnique({
      where: {
        entityType_categoryKey: {
          entityType,
          categoryKey: key,
        },
      },
    });
    if (rule) {
      return rule.policyMode;
    }
  }
  const defaults = getDefaultPolicyMap(entityType);
  return defaults[key] ?? ApprovalPolicyMode.OPTIONAL_APPROVAL;
}

export async function requiresMandatoryAdminApproval(
  entityType: AssessmentEntityType,
  categoryKey: string,
): Promise<boolean> {
  const mode = await resolveApprovalPolicy(entityType, categoryKey);
  return mode === ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL;
}

export async function listEffectiveApprovalPolicies(): Promise<{
  examinations: Array<{ categoryKey: string; policyMode: ApprovalPolicyMode; source: 'db' | 'default' }>;
  assignments: Array<{ categoryKey: string; policyMode: ApprovalPolicyMode; source: 'db' | 'default' }>;
  lessons: Array<{ categoryKey: string; policyMode: ApprovalPolicyMode; source: 'db' | 'default' }>;
}> {
  const rules =
    typeof prisma.approvalPolicyRule?.findMany === 'function'
      ? await prisma.approvalPolicyRule.findMany({ orderBy: [{ entityType: 'asc' }, { categoryKey: 'asc' }] })
      : [];

  const examMap = new Map<string, { categoryKey: string; policyMode: ApprovalPolicyMode; source: 'db' | 'default' }>();
  for (const [k, v] of Object.entries(DEFAULT_EXAM_POLICIES)) {
    examMap.set(k, { categoryKey: k, policyMode: v, source: 'default' });
  }

  const assignmentMap = new Map<
    string,
    { categoryKey: string; policyMode: ApprovalPolicyMode; source: 'db' | 'default' }
  >();
  for (const [k, v] of Object.entries(DEFAULT_ASSIGNMENT_POLICIES)) {
    assignmentMap.set(k, { categoryKey: k, policyMode: v, source: 'default' });
  }

  const lessonMap = new Map<
    string,
    { categoryKey: string; policyMode: ApprovalPolicyMode; source: 'db' | 'default' }
  >();
  for (const [k, v] of Object.entries(DEFAULT_LESSON_POLICIES)) {
    lessonMap.set(k, { categoryKey: k, policyMode: v, source: 'default' });
  }

  for (const rule of rules) {
    const entry = { categoryKey: rule.categoryKey, policyMode: rule.policyMode, source: 'db' as const };
    if (rule.entityType === AssessmentEntityType.EXAMINATION) {
      examMap.set(rule.categoryKey, entry);
    } else if (rule.entityType === AssessmentEntityType.LESSON) {
      lessonMap.set(rule.categoryKey, entry);
    } else {
      assignmentMap.set(rule.categoryKey, entry);
    }
  }

  return {
    examinations: [...examMap.values()],
    assignments: [...assignmentMap.values()],
    lessons: [...lessonMap.values()],
  };
}
