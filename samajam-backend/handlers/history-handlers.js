function createParticipationHistoryHandler(pool) {
    return async (req, res) => {
        const festId = Number(req.params.id);

        if (!Number.isInteger(festId) || festId <= 0) {
            return res.status(400).json({
                error: 'Invalid fest ID'
            });
        }
        
        try {
            const [festRows] = await pool.promise().query(
                'SELECT fest_id, team_id FROM fests WHERE fest_id = ?',
                [festId]
            );
            if (festRows.length === 0) {
                return res.status(404).json({
                    message: 'Fest not found'
                });
            }
            const currentTeamId = festRows[0].team_id;
            const [participants] = await pool.promise().query(
                `SELECT
                    p.participant_id,
                    p.participant_name,
                    p.category,
                    COUNT(
                        CASE
                            WHEN pr.participated = 1 THEN pr.record_id
                            END        
                    ) AS total_participations,
                    COUNT(
                        CASE
                            WHEN pr.participated = 1
                            AND f.team_id = ? THEN pr.record_id
                        END        
                    ) AS current_team_participations,
                    COUNT(
                        CASE
                            WHEN pr.participated = 1
                            AND f.team_id <> ? THEN pr.record_id
                        END        
                    ) AS other_team_participations
                    
                FROM participants p
                LEFT JOIN participation_records pr
                    ON pr.actual_participant_id = p.participant_id
                LEFT JOIN assignments a
                    ON pr.assignment_id = a.assignment_id
                LEFT JOIN fest_programmes fp
                    ON a.fest_programme_id = fp.fest_programme_id
                LEFT JOIN fests f
                    ON fp.fest_id = f.fest_id
                WHERE p.is_active = 1
                GROUP BY
                    p.participant_id,
                    p.participant_name,
                    p.category`,
                [currentTeamId, currentTeamId]
            );
            return res.status(200).json({
                fest_id: festId,
                team_id: currentTeamId,
                participants
            });

        } catch (err) {
            console.error('Error fetching participation history:', err.message);
            return res.status(500).json({
                error: 'Failed to fetch participation history'
            });
        }
    };
}

module.exports = {
    createParticipationHistoryHandler
};