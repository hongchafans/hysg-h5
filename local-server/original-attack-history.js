// Generated from frozen c63ca7736e3fef0f9b57ab8ec9ba9d021acc17ed. Run tools/as3-native-port/export-attack-history.mjs; do not edit.
export function createOriginalAttackHistory(postgres, Date) {
    class NeighbourAttack {
        attacks = 0;
        attacks_today = 0;
        last_attack_at = new Date();
        retaliations_owed = 0;
    }
    let AttackPermission;
    (function (AttackPermission) {
        AttackPermission[AttackPermission["ATTACKABLE"] = 1] = "ATTACKABLE";
        AttackPermission[AttackPermission["HIGHER_LEVEL"] = 2] = "HIGHER_LEVEL";
        AttackPermission[AttackPermission["LEVEL_RESTRICTION"] = 3] = "LEVEL_RESTRICTION";
        AttackPermission[AttackPermission["VENGEANCE_MODE"] = 4] = "VENGEANCE_MODE";
        AttackPermission[AttackPermission["DAMAGE_PROTECTION"] = 5] = "DAMAGE_PROTECTION";
        AttackPermission[AttackPermission["SPECIAL_PROTECTION"] = 6] = "SPECIAL_PROTECTION";
        AttackPermission[AttackPermission["UNDER_ATTACK"] = 7] = "UNDER_ATTACK";
        AttackPermission[AttackPermission["TRUCE_ACTIVE"] = 9] = "TRUCE_ACTIVE";
    })(AttackPermission || (AttackPermission = {}));
    const DAILY_ATTACK_LIMIT = 10;
    const ATTACK_LIMIT_EXCLUSION_DAYS = 14;
    const REVENGE_WINDOW_DAYS = 14;
    const recordAttack = async (attackerId, defenderId, type, permission) => {
        const pair = { type, attacker_id: attackerId, defender_id: defenderId };
        let neighbourAttack = await postgres.em.findOne(NeighbourAttack, pair);
        if (!neighbourAttack)
            neighbourAttack = postgres.em.create(NeighbourAttack, pair);
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const isFirstToday = neighbourAttack.last_attack_at < todayStart;
        neighbourAttack.attacks += 1;
        neighbourAttack.attacks_today = isFirstToday ? 1 : neighbourAttack.attacks_today + 1;
        neighbourAttack.last_attack_at = new Date();
        if (permission === AttackPermission.HIGHER_LEVEL) {
            neighbourAttack.retaliations_owed += 1;
        }
        if (permission === AttackPermission.VENGEANCE_MODE) {
            const where = { type, attacker_id: defenderId, defender_id: attackerId };
            const incomingAttack = await postgres.em.findOne(NeighbourAttack, where);
            if (incomingAttack) {
                incomingAttack.retaliations_owed = Math.max(0, incomingAttack.retaliations_owed - 1);
            }
        }
        postgres.em.persist(neighbourAttack);
        await postgres.em.flush();
    };
    const getRetaliationsOwed = async (userId, otherId, type) => {
        const where = { type, attacker_id: otherId, defender_id: userId };
        const incomingAttack = await postgres.em.findOne(NeighbourAttack, where, { fields: ["retaliations_owed"] });
        if (!incomingAttack)
            return 0;
        return incomingAttack.retaliations_owed;
    };
    const getRecentOpponentIds = async (userId, type) => {
        const cutoff = new Date(Date.now() - REVENGE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
        const where = {
            type,
            last_attack_at: { $gte: cutoff },
            $or: [{ attacker_id: userId }, { defender_id: userId }]
        };
        const neighbourAttacks = await postgres.em.find(NeighbourAttack, where, { fields: ["attacker_id", "defender_id"] });
        return new Set(neighbourAttacks.map(({ attacker_id, defender_id }) => (attacker_id === userId ? defender_id : attacker_id)));
    };
    const applyAttackHistory = async (userId, neighbours, type) => {
        if (!neighbours.length)
            return neighbours;
        const neighbourIds = neighbours.map((neighbour) => neighbour.userid);
        const neighbourAttacks = await postgres.em.find(NeighbourAttack, {
            type,
            $or: [
                { attacker_id: userId, defender_id: { $in: neighbourIds } },
                { defender_id: userId, attacker_id: { $in: neighbourIds } },
            ],
        });
        const exclusionStart = new Date(Date.now() - ATTACK_LIMIT_EXCLUSION_DAYS * 24 * 60 * 60 * 1000);
        const attacksTo = new Map();
        const attacksFrom = new Map();
        const retaliations = new Map();
        const excluded = new Set();
        for (const { attacker_id, defender_id, attacks, attacks_today, last_attack_at, retaliations_owed } of neighbourAttacks) {
            const isAttacker = attacker_id === userId;
            const neighbourId = isAttacker ? defender_id : attacker_id;
            if (isAttacker) {
                attacksTo.set(neighbourId, attacks);
            }
            else {
                attacksFrom.set(neighbourId, attacks);
                retaliations.set(neighbourId, retaliations_owed);
            }
            if (attacks_today >= DAILY_ATTACK_LIMIT && last_attack_at >= exclusionStart) {
                excluded.add(neighbourId);
            }
        }
        return neighbours
            .filter((neighbour) => !excluded.has(neighbour.userid))
            .map((neighbour) => ({
            ...neighbour,
            attacksto: attacksTo.get(neighbour.userid) ?? 0,
            attacksfrom: attacksFrom.get(neighbour.userid) ?? 0,
            retaliatecount: retaliations.get(neighbour.userid) ?? 0,
        }));
    };
    return { NeighbourAttack, recordAttack, getRetaliationsOwed, getRecentOpponentIds, applyAttackHistory };
}
