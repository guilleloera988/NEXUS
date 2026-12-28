const CODE = /^SKP-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}$/;

/** A SkillPass credential's code, as printed next to its QR. */
export const isCredentialCode = (value: unknown): value is string => typeof value === 'string' && CODE.test(value);
