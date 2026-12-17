function createParticipantRecommendationHandler(pool) {
    return async (req, res) => {
        const festId = Number(req.params.id);

        if (!Number.isInteger(festId) || festId <= 0) {
            return res.status(400).json({
                error: 'Invalid fest ID'
            });
        }

        const festProgrammeId = Number(req.query.festProgrammeId);
        if (festProgrammeId <= 0 || !Number.isInteger(festProgrammeId)) {
            return res.status(400).json({
                error: 'Invalid fest programme ID'
            });
        }
        try {
            
            const [festRows] = await pool.promise().query(
                'SELECT fest_id, team_id, status FROM fests WHERE fest_id = ?',
                [festId]
            );
            if (festRows.length === 0) {
                return res.status(404).json({
                    message: 'Fest not found'
                });
            }
            const currentTeamId = festRows[0].team_id;
            const festStatus = festRows[0].status;

            if (festStatus !== 'Pending') {
                return res.status(400).json({
                    error: 'Recommendation can only be made for fests with pending status'
                });
            }
            
            const [festProgrammeRows] = await pool.promise().query(
                `SELECT 
                    fp.fest_programme_id,
                    fp.programme_id,
                    p.allowed_category
                FROM fest_programmes fp
                JOIN programmes p
                    ON p.programme_id = fp.programme_id
                WHERE fp.fest_programme_id = ? AND fp.fest_id = ?`,
                [festProgrammeId, festId]
            );
            if (festProgrammeRows.length === 0) {
                return res.status(404).json({
                    message: 'Programme not found in this fest'
                });
            }
            const programmeId = festProgrammeRows[0].programme_id;
            const allowedCategory = festProgrammeRows[0].allowed_category;

            const [participants] = await pool.promise().query(
                `SELECT DISTINCT
                    p.participant_id,
                    p.participant_name,
                    p.category
                FROM participants p
                JOIN team_memberships tm
                    ON tm.participant_id = p.participant_id
                WHERE p.is_active = 1
                AND tm.team_id = ?
                AND tm.end_date IS NULL`,
                [currentTeamId]
            );

            const [assignmentCounts] = await pool.promise().query(
                `SELECT
                    a.assigned_participant_id AS participant_id,
                    COUNT(*) AS assignment_count
                FROM assignments a
                JOIN fest_programmes fp
                    ON fp.fest_programme_id = a.fest_programme_id
                WHERE fp.fest_id = ?
                GROUP BY a.assigned_participant_id`,
                [festId]
            );

            const [historyCounts] = await pool.promise().query(
                `SELECT
                    pr.actual_participant_id AS participant_id,
                    COUNT(*) AS current_team_participations
                FROM participation_records pr
                JOIN assignments a
                    ON a.assignment_id = pr.assignment_id
                JOIN fest_programmes fp
                    ON fp.fest_programme_id = a.fest_programme_id
                JOIN fests f
                    ON f.fest_id = fp.fest_id
                WHERE pr.participated = 1
                AND f.team_id = ?
                AND f.fest_id <> ?
                AND f.status = 'Completed'
                GROUP BY pr.actual_participant_id`,
                [currentTeamId, festId]
            );

            const [otherTeamHistoryCounts] = await pool.promise().query(
                `SELECT
                    pr.actual_participant_id AS participant_id,
                    COUNT(*) AS other_team_participations
                FROM participation_records pr
                JOIN assignments a
                    ON a.assignment_id = pr.assignment_id
                JOIN fest_programmes fp
                    ON fp.fest_programme_id = a.fest_programme_id
                JOIN fests f
                    ON f.fest_id = fp.fest_id
                WHERE pr.participated = 1
                AND f.team_id <> ?
                AND f.fest_id <> ?
                AND f.status = 'Completed'
                GROUP BY pr.actual_participant_id`,
                [currentTeamId, festId]
            );
            
            const [programmeHistoryCounts] = await pool.promise().query(
                `SELECT
                    pr.actual_participant_id AS participant_id,
                    COUNT(*) AS programme_participations
                FROM participation_records pr
                JOIN assignments a
                    ON a.assignment_id = pr.assignment_id
                JOIN fest_programmes fp
                    ON fp.fest_programme_id = a.fest_programme_id
                JOIN fests f
                    ON f.fest_id = fp.fest_id
                WHERE pr.participated = 1
                AND fp.programme_id = ?
                AND f.fest_id <> ?
                AND f.status = 'Completed'
                GROUP BY pr.actual_participant_id`,
                [programmeId, festId]
            );

            const recommendations = participants.map(participant => {
                const assignment = assignmentCounts.find(
                    item => item.participant_id === participant.participant_id
                )
                const assignmentCount = Number(assignment?.assignment_count ?? 0);
                const programmeHistory = programmeHistoryCounts.find(
                    item => item.participant_id === participant.participant_id
                );
                const programmeParticipations = Number(
                    programmeHistory?.programme_participations ?? 0
                );
                const currentTeamHistory = historyCounts.find(
                    item => item.participant_id === participant.participant_id
                );
                const currentTeamParticipations = Number(
                    currentTeamHistory?.current_team_participations ?? 0
                );
                const otherTeamHistory = otherTeamHistoryCounts.find(
                    item => item.participant_id === participant.participant_id
                );
                const otherTeamParticipations = Number(
                    otherTeamHistory?.other_team_participations ?? 0
                );
                const requiresCategoryOverride =
                    allowedCategory !== 'Both' &&
                    participant.category !== allowedCategory;

                return {
                    participantId: participant.participant_id,
                    participantName: participant.participant_name,
                    category: participant.category,
                    assignmentCount: assignmentCount,
                    programmeParticipations: programmeParticipations,
                    currentTeamParticipations: currentTeamParticipations,
                    otherTeamParticipations: otherTeamParticipations,
                    requiresCategoryOverride: requiresCategoryOverride
                };

            });

            recommendations.sort((a, b) =>
                a.assignmentCount - b.assignmentCount ||
                Number(a.requiresCategoryOverride) - Number(b.requiresCategoryOverride) ||
                a.programmeParticipations - b.programmeParticipations ||
                a.currentTeamParticipations - b.currentTeamParticipations ||
                a.otherTeamParticipations - b.otherTeamParticipations ||
                a.participantId - b.participantId
            );

            return res.status(200).json({
                festId,
                festProgrammeId,
                programmeId,
                recommendations
            });
        }catch (error) {
            console.error('Error fetching participant recommendations:', error);
            return res.status(500).json({
                error: 'An error occurred while fetching participant recommendations'
            });
        };
       
    };
};

module.exports = {
    createParticipantRecommendationHandler
};



