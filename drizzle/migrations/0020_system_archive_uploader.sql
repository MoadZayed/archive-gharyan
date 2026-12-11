-- Reserved uploader for environment-authenticated administrators.
-- No password or login identifier is assigned to this locked account.
INSERT INTO students (id, collegeId, fullName, role, isAccountLocked, registrationStatus, verificationStatus, isApproved)
SELECT -1, 1, 'GITA system archive', 'admin', TRUE, 'suspended', 'PENDING', FALSE
WHERE NOT EXISTS (SELECT 1 FROM students WHERE id = -1);
