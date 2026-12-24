process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'mysql://selva_user:selva_password@localhost:3306/selva_education_centre';
process.env.JWT_ACCESS_SECRET = 'test-secret-key-at-least-32-characters-long-12345';
process.env.UPLOAD_DIR = './tests/.tmp-uploads';
