import { PrismaClient } from "@prisma/client"
import * as bcrypt from "bcryptjs"
import { MODULE_CATALOG } from "../src/lib/access/modules"

const prisma = new PrismaClient()

// Módulos não-administrativos (operacional + financeiro). Páginas do grupo
// "admin" (/admin/users, /configuracoes) seguem protegidas por papel ADMIN/DEV.
const NON_ADMIN_MODULE_KEYS = MODULE_CATALOG
    .filter((m) => m.group !== "admin")
    .map((m) => m.key)

// Acesso default por papel, preservando o comportamento atual:
// - VENDEDOR: apenas home/orcamento/obras (espelha a allowlist hardcoded antiga).
// - VISITANTE: navega livre por todas as páginas não-administrativas (hoje não é restrito).
// - ADMIN/DEV: NENHUMA linha (bypass total no resolver). Não seedar.
const DEFAULT_ROLE_MODULES: Record<string, string[]> = {
    VENDEDOR: ["home", "orcamento", "obras"],
    VISITANTE: [...NON_ADMIN_MODULE_KEYS],
}

async function main() {
    console.log("🌱 Starting Security Seed (Users & Roles)...")

    // 1. Roles
    const roles = [
        { name: "ADMIN", label: "Administrador" },
        { name: "DEV", label: "Desenvolvedor" },
        { name: "VENDEDOR", label: "Vendedor" },
        { name: "VISITANTE", label: "Visitante" },
    ]

    const roleMap: Record<string, number> = {}

    for (const r of roles) {
        let role = await prisma.role.findUnique({ where: { name: r.name } })
        if (!role) {
            console.log(`  -> Creating Role: ${r.name}`)
            role = await prisma.role.create({ data: r })
        } else {
            console.log(`  -> Role exists: ${r.name}`)
        }
        roleMap[r.name] = role.id
    }

    // 1.1 Acesso default por papel (idempotente)
    for (const [roleName, moduleKeys] of Object.entries(DEFAULT_ROLE_MODULES)) {
        const roleId = roleMap[roleName]
        if (!roleId) continue
        if (moduleKeys.length === 0) continue

        await prisma.roleModuleAccess.createMany({
            data: moduleKeys.map((module_key) => ({ role_id: roleId, module_key })),
            skipDuplicates: true,
        })
        console.log(`  -> Access seeded for ${roleName}: ${moduleKeys.join(", ")}`)
    }

    // Criação opcional. Nunca alterar senha, perfil ou estado de uma conta existente.
    const email = process.env.GD_BOOTSTRAP_EMAIL?.trim().toLowerCase()
    const password = process.env.GD_BOOTSTRAP_PASSWORD
    if (email && !await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
        if (!password || password.trim().length < 16 || Buffer.byteLength(password) > 72) {
            throw new Error("Defina GD_BOOTSTRAP_PASSWORD com pelo menos 16 caracteres e até 72 bytes.")
        }
        await prisma.user.create({
            data: {
                name: process.env.GD_BOOTSTRAP_NAME?.trim() || "Administrador",
                email,
                password_hash: await bcrypt.hash(password, 10),
                is_active: true,
                roles: { create: { role_id: roleMap.ADMIN } },
            },
        })
        console.log("Administrador criado.")
    }

    console.log("✅ Security seed completed.")
}

main()
    .then(async () => {
        await prisma.$disconnect()
    })
    .catch(async (e) => {
        console.error(e)
        await prisma.$disconnect()
        process.exit(1)
    })
