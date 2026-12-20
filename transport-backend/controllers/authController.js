const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');

function createToken(user) {
    return jwt.sign(
        { id: user.id, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );
}

async function register(req, res) {
    const { nom, email, mot_de_passe, role = 'client' } = req.body;

    if (!nom || !email || !mot_de_passe || !['client', 'chauffeur'].includes(role)) {
        return res.status(400).json({ message: 'Nom, email, mot de passe et rôle valides requis' });
    }

    try {
        const passwordHash = await bcrypt.hash(mot_de_passe, 12);
        const result = await pool.query(
            `INSERT INTO utilisateurs (nom, email, mot_de_passe, role)
             VALUES ($1, $2, $3, $4)
             RETURNING id, nom, email, role`,
            [nom, email, passwordHash, role]
        );

        const user = result.rows[0];
        res.status(201).json({ utilisateur: user, token: createToken(user) });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ message: 'Cet email est déjà utilisé' });
        }
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la création du compte' });
    }
}

async function login(req, res) {
    const { email, mot_de_passe } = req.body;

    if (!email || !mot_de_passe) {
        return res.status(400).json({ message: 'Email et mot de passe requis' });
    }

    try {
        const result = await pool.query(
            'SELECT id, nom, email, mot_de_passe, role FROM utilisateurs WHERE email = $1',
            [email]
        );
        const user = result.rows[0];

        if (!user || !(await bcrypt.compare(mot_de_passe, user.mot_de_passe))) {
            return res.status(401).json({ message: 'Identifiants invalides' });
        }

        delete user.mot_de_passe;
        res.json({ utilisateur: user, token: createToken(user) });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la connexion' });
    }
}

module.exports = { register, login };
