// apps/auth-service/src/services/uploads.js
const path = require('path');
const fs = require('fs');
const multer = require('multer');

// Shared upload root — same path used by backend so avatars are accessible
// from the same /uploads static route.
const root = path.resolve(__dirname, '../../../..');
const uploadRoot = process.env.UPLOAD_DIR || path.join(root, 'uploads');
fs.mkdirSync(uploadRoot, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadRoot),
    filename: (_req, file, cb) => {
        const ext = (path.extname(file.originalname) || '').toLowerCase();
        cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
});

const uploadImage = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (!/^image\/(png|jpe?g|webp)$/.test(file.mimetype)) return cb(new Error('INVALID_IMAGE_TYPE'));
        cb(null, true);
    },
});

function publicUrl(filename) {
    return `/uploads/${filename}`;
}

module.exports = { uploadImage, publicUrl, uploadRoot };
