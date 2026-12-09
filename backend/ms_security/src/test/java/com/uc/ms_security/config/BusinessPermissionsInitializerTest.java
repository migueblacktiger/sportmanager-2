package com.uc.ms_security.config;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;

import com.uc.ms_security.entity.Permission;
import com.uc.ms_security.entity.Role;
import com.uc.ms_security.entity.RolePermission;
import com.uc.ms_security.repository.PermissionRepository;
import com.uc.ms_security.repository.RolePermissionRepository;
import com.uc.ms_security.repository.RoleRepository;
import com.uc.ms_security.service.AuthService;

class BusinessPermissionsInitializerTest {
    private static final int CURRENT_CATALOG_SIZE = 136;
    private static final int PERSONAL_COUNT = 15;
    private static final int SHARED_READ_COUNT = 5;
    private static final int ADMIN_COUNT = CURRENT_CATALOG_SIZE - PERSONAL_COUNT;
    private static final int USER_COUNT = PERSONAL_COUNT + SHARED_READ_COUNT;
    private static final Map<String, String> EXPECTED = Map.ofEntries(
            Map.entry("POST /negocio/sports", "Sport"),
            Map.entry("GET /negocio/sports", "Sport"),
            Map.entry("GET /negocio/sports/{id}", "Sport"),
            Map.entry("PATCH /negocio/sports/{id}", "Sport"),
            Map.entry("DELETE /negocio/sports/{id}", "Sport"),
            Map.entry("POST /negocio/teams", "Team"),
            Map.entry("GET /negocio/teams", "Team"),
            Map.entry("GET /negocio/teams/{id}", "Team"),
            Map.entry("PATCH /negocio/teams/{id}", "Team"),
            Map.entry("DELETE /negocio/teams/{id}", "Team"),
            Map.entry("POST /negocio/team-sports", "TeamSport"),
            Map.entry("GET /negocio/team-sports/teams/{teamId}", "TeamSport"),
            Map.entry("GET /negocio/team-sports/sports/{sportId}", "TeamSport"),
            Map.entry("DELETE /negocio/team-sports/{teamId}/{sportId}", "TeamSport"),
            Map.entry("POST /negocio/players", "Player"),
            Map.entry("GET /negocio/players", "Player"),
            Map.entry("GET /negocio/players/{id}", "Player"),
            Map.entry("PATCH /negocio/players/{id}", "Player"),
            Map.entry("DELETE /negocio/players/{id}", "Player"),
            Map.entry("POST /negocio/habilidades", "Skill"),
            Map.entry("GET /negocio/habilidades", "Skill"),
            Map.entry("GET /negocio/habilidades/{id}", "Skill"),
            Map.entry("PATCH /negocio/habilidades/{id}", "Skill"),
            Map.entry("DELETE /negocio/habilidades/{id}", "Skill"),
            Map.entry("POST /negocio/player-skills", "PlayerSkill"),
            Map.entry("GET /negocio/player-skills/players/{playerId}", "PlayerSkill"),
            Map.entry("GET /negocio/player-skills/skills/{skillId}", "PlayerSkill"),
            Map.entry("DELETE /negocio/player-skills/{playerId}/{skillId}", "PlayerSkill"),
            Map.entry("POST /negocio/player-teams", "PlayerTeam"),
            Map.entry("GET /negocio/player-teams/teams/{teamId}", "PlayerTeam"),
            Map.entry("GET /negocio/player-teams/players/{playerId}", "PlayerTeam"),
            Map.entry("PATCH /negocio/player-teams/{id}/finish", "PlayerTeam"),
            Map.entry("POST /negocio/tournaments", "Tournament"),
            Map.entry("GET /negocio/tournaments", "Tournament"),
            Map.entry("GET /negocio/tournaments/{id}", "Tournament"),
            Map.entry("PATCH /negocio/tournaments/{id}", "Tournament"),
            Map.entry("DELETE /negocio/tournaments/{id}", "Tournament"),
            Map.entry("POST /negocio/tournaments/{tournamentId}/registrations", "TournamentRegistration"),
            Map.entry("GET /negocio/tournaments/{tournamentId}/registrations", "TournamentRegistration"),
            Map.entry("GET /negocio/teams/{teamId}/registrations", "TournamentRegistration"),
            Map.entry("DELETE /negocio/tournaments/{tournamentId}/registrations/{teamId}", "TournamentRegistration"),
            Map.entry("POST /negocio/matches/{matchId}/audiences/tickets", "MatchAudience"),
            Map.entry("GET /negocio/matches/{matchId}/audiences/tickets", "MatchAudience"),
            Map.entry("DELETE /negocio/matches/{matchId}/audiences/tickets/{fanId}", "MatchAudience"),
            Map.entry("POST /negocio/matches/{matchId}/audiences/bets", "MatchAudience"),
            Map.entry("GET /negocio/matches/{matchId}/audiences/bets", "MatchAudience"),
            Map.entry("DELETE /negocio/matches/{matchId}/audiences/bets/{fanId}", "MatchAudience"),
            Map.entry("PATCH /negocio/matches/{matchId}/ticket-sale", "MatchTicketInventory"),
            Map.entry(
                    "PUT /negocio/matches/{matchId}/ticket-localities/{localityId}",
                    "MatchTicketInventory"),
            Map.entry("GET /negocio/matches/{matchId}/ticket-localities", "MatchTicketInventory"),
            Map.entry("POST /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking", "MatchTracking"),
            Map.entry("GET /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking", "MatchTracking"),
            Map.entry("GET /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/eligible-players", "MatchTracking"),
            Map.entry("PUT /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/participants", "MatchTracking"),
            Map.entry("PUT /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/ball", "MatchTracking"),
            Map.entry("POST /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/positions", "MatchTracking"),
            Map.entry("GET /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/positions", "MatchTracking"),
            Map.entry("GET /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/stream", "MatchTracking"),
            Map.entry("PATCH /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/finish", "MatchTracking"),
            Map.entry("POST /negocio/fans/{fanId}/payment-methods", "PaymentMethod"),
            Map.entry("GET /negocio/fans/{fanId}/payment-methods", "PaymentMethod"),
            Map.entry("GET /negocio/fans/{fanId}/payment-methods/{id}", "PaymentMethod"),
            Map.entry("PATCH /negocio/fans/{fanId}/payment-methods/{id}", "PaymentMethod"),
            Map.entry("DELETE /negocio/fans/{fanId}/payment-methods/{id}", "PaymentMethod"),
            Map.entry("GET /negocio/betting/matches", "MatchBetting"),
            Map.entry("POST /negocio/matches/{matchId}/betting", "MatchBetting"),
            Map.entry("GET /negocio/matches/{matchId}/betting", "MatchBetting"),
            Map.entry("PATCH /negocio/matches/{matchId}/betting", "MatchBetting"),
            Map.entry("GET /negocio/matches/{matchId}/bets", "MatchBetting"),
            Map.entry("POST /negocio/fans/{fanId}/bets", "Bet"),
            Map.entry("GET /negocio/fans/{fanId}/bets", "Bet"),
            Map.entry("GET /negocio/fans/{fanId}/bets/{id}", "Bet"),
            Map.entry("PATCH /negocio/fans/{fanId}/bets/{id}", "Bet"),
            Map.entry("GET /negocio/fans/{fanId}/bet-settlements", "BetSettlement"),
            Map.entry("GET /negocio/fans/{fanId}/bets/{id}/settlement", "BetSettlement"),
            Map.entry("PATCH /negocio/fans/{fanId}/bets/{id}/cancel", "BetSettlement"),
            Map.entry("GET /negocio/fans/{fanId}/bet-notifications", "BetNotification"),
            Map.entry("PATCH /negocio/fans/{fanId}/bet-notifications/{id}/read", "BetNotification"),
            Map.entry("GET /negocio/matches/{matchId}/bets/settlements", "BetSettlement"),
            Map.entry("POST /negocio/matches/{matchId}/bets/settlement", "BetSettlement"),
            Map.entry("POST /negocio/tournaments/{tournamentId}/venues", "TournamentVenue"),
            Map.entry("GET /negocio/tournaments/{tournamentId}/venues", "TournamentVenue"),
            Map.entry("GET /negocio/venues/{venueId}/tournaments", "TournamentVenue"),
            Map.entry("DELETE /negocio/tournaments/{tournamentId}/venues/{venueId}", "TournamentVenue"),
            Map.entry("POST /negocio/venues/{venueId}/localities", "VenueLocality"),
            Map.entry("GET /negocio/venues/{venueId}/localities", "VenueLocality"),
            Map.entry("GET /negocio/venues/{venueId}/localities/{localityId}", "VenueLocality"),
            Map.entry("PATCH /negocio/venues/{venueId}/localities/{localityId}", "VenueLocality"),
            Map.entry("DELETE /negocio/venues/{venueId}/localities/{localityId}", "VenueLocality")
    );
    private static final Map<String, String> EXPECTED_USER_PERMISSIONS = Map.of(
            "GET /negocio/me/profiles", "OwnProfiles",
            "PUT /negocio/me/profiles", "OwnProfiles",
            "GET /negocio/ticket-sales/matches", "TicketSale",
            "GET /negocio/ticket-sales/matches/{matchId}/localities", "TicketSale",
            "POST /negocio/ticket-sales/matches/{matchId}/reservations", "TicketReservation",
            "GET /negocio/me/ticket-reservations", "TicketReservation",
            "GET /negocio/me/ticket-reservations/{reservationId}", "TicketReservation",
            "PATCH /negocio/me/ticket-reservations/{reservationId}/cancel", "TicketReservation"
    );

    private PermissionRepository permissionRepository;
    private RoleRepository roleRepository;
    private RolePermissionRepository rolePermissionRepository;
    private BusinessPermissionsInitializer initializer;
    private final Map<String, Permission> permissions = new LinkedHashMap<>();
    private final Map<String, RolePermission> assignments = new LinkedHashMap<>();
    private Role administrator;
    private Role baseUser;
    private long nextId;

    @BeforeEach
    void setUp() {
        nextId = 100;
        permissions.clear();
        assignments.clear();
        permissionRepository = mock(PermissionRepository.class);
        roleRepository = mock(RoleRepository.class);
        rolePermissionRepository = mock(RolePermissionRepository.class);
        administrator = role(73L, AuthService.ADMIN_ROLE);
        baseUser = role(74L, AuthService.DEFAULT_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(baseUser));
        initializer = new BusinessPermissionsInitializer(permissionRepository, roleRepository, rolePermissionRepository);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE)).thenReturn(Optional.of(administrator));
        when(permissionRepository.findByUrlAndMethod(anyString(), anyString()))
                .thenAnswer(call -> Optional.ofNullable(permissions.get(call.getArgument(1) + " " + call.getArgument(0))));
        when(permissionRepository.save(any(Permission.class))).thenAnswer(call -> {
            Permission permission = call.getArgument(0);
            permission.setId(nextId++);
            String key = permission.getMethod() + " " + permission.getUrl();
            assertFalse(permissions.containsKey(key), "Duplicate permission insert");
            permissions.put(key, permission);
            return permission;
        });
        when(rolePermissionRepository.existsByRoleIdAndPermissionId(anyLong(), anyLong()))
                .thenAnswer(call -> assignments.containsKey(pair(call.getArgument(0), call.getArgument(1))));
        when(rolePermissionRepository.save(any(RolePermission.class))).thenAnswer(call -> {
            RolePermission assignment = call.getArgument(0);
            String key = pair(assignment.getRole().getId(), assignment.getPermission().getId());
            assertFalse(assignments.containsKey(key), "Duplicate association insert");
            assignment.setId(nextId++);
            assignments.put(key, assignment);
            return assignment;
        });
    }

    @Test
    void ordinaryStartupDoesNothingAndDoesNotRestoreRevokedGrants() {
        initializer.run(new DefaultApplicationArguments());
        verifyNoInteractions(permissionRepository, roleRepository, rolePermissionRepository);
        assertTrue(permissions.isEmpty());
        assertTrue(assignments.isEmpty());
    }

    @Test
    void createsTheCurrentCatalogWithFunctionalRoleGrants() {
        seed();
        assertEquals(EXPECTED, permissionModels(EXPECTED));
        assertEquals(CURRENT_CATALOG_SIZE, permissions.size());
        assertEquals(CURRENT_CATALOG_SIZE + SHARED_READ_COUNT, assignments.size());
        assertEquals("Skill", permissions.get("GET /negocio/habilidades").getModel());
        assertEquals("PlayerSkill", permissions.get(
                "GET /negocio/player-skills/players/{playerId}").getModel());
        assertEquals("Tournament", permissions.get("POST /negocio/tournaments").getModel());
        assertEquals("Tournament", permissions.get("GET /negocio/tournaments").getModel());
        assertEquals("Tournament", permissions.get("GET /negocio/tournaments/{id}").getModel());
        assertEquals("Tournament", permissions.get("PATCH /negocio/tournaments/{id}").getModel());
        assertEquals("Tournament", permissions.get("DELETE /negocio/tournaments/{id}").getModel());
        assertEquals("TournamentVenue", permissions.get(
                "POST /negocio/tournaments/{tournamentId}/venues").getModel());
        assertEquals("TournamentVenue", permissions.get(
                "GET /negocio/tournaments/{tournamentId}/venues").getModel());
        assertEquals("TournamentVenue", permissions.get(
                "GET /negocio/venues/{venueId}/tournaments").getModel());
        assertEquals("TournamentVenue", permissions.get(
                "DELETE /negocio/tournaments/{tournamentId}/venues/{venueId}").getModel());
        assertEquals("VenueLocality", permissions.get(
                "POST /negocio/venues/{venueId}/localities").getModel());
        assertEquals("VenueLocality", permissions.get(
                "GET /negocio/venues/{venueId}/localities").getModel());
        assertEquals("VenueLocality", permissions.get(
                "GET /negocio/venues/{venueId}/localities/{localityId}").getModel());
        assertEquals("VenueLocality", permissions.get(
                "PATCH /negocio/venues/{venueId}/localities/{localityId}").getModel());
        assertEquals("VenueLocality", permissions.get(
                "DELETE /negocio/venues/{venueId}/localities/{localityId}").getModel());
        assertEquals("TournamentPhase", permissions.get(
                "POST /negocio/tournaments/{tournamentId}/phases").getModel());
        assertEquals("TournamentPhase", permissions.get(
                "GET /negocio/tournaments/{tournamentId}/phases").getModel());
        assertEquals("TournamentPhase", permissions.get("GET /negocio/phases/{id}").getModel());
        assertEquals("TournamentPhase", permissions.get("PATCH /negocio/phases/{id}").getModel());
        assertEquals("TournamentPhase", permissions.get("DELETE /negocio/phases/{id}").getModel());
        assertEquals("MatchTicketInventory", permissions.get(
                "PATCH /negocio/matches/{matchId}/ticket-sale").getModel());
        assertEquals("MatchTicketInventory", permissions.get(
                "PUT /negocio/matches/{matchId}/ticket-localities/{localityId}").getModel());
        assertEquals("MatchTicketInventory", permissions.get(
                "GET /negocio/matches/{matchId}/ticket-localities").getModel());
        assertEquals(ADMIN_COUNT, assignments.values().stream().filter(a -> a.getRole().equals(administrator)).count());
        assertEquals(USER_COUNT, assignments.values().stream().filter(a -> a.getRole().equals(baseUser)).count());
        verify(roleRepository).findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE);
        verify(roleRepository).findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE);
        verifyNoMoreInteractions(roleRepository);
    }

    @Test
    void repeatedExecutionDoesNotInsertOrUpdateAnything() {
        seed();
        Map<String, Permission> originalPermissions = new LinkedHashMap<>(permissions);
        Map<String, RolePermission> originalAssignments = new LinkedHashMap<>(assignments);
        clearInvocations(permissionRepository, roleRepository, rolePermissionRepository);
        seed();
        assertEquals(originalPermissions, permissions);
        assertEquals(originalAssignments, assignments);
        verify(permissionRepository, never()).save(any(Permission.class));
        verify(rolePermissionRepository, never()).save(any(RolePermission.class));
        verify(permissionRepository, never()).delete(any(Permission.class));
        verify(rolePermissionRepository, never()).delete(any(RolePermission.class));
    }

    @Test
    void preservesExistingDefinitionsManualGrantsAndOtherRolesWhenOnlySomeAreMissing() {
        Permission existingBusiness = existing("GET /negocio/sports", "ExistingLabel");
        Permission unrelated = existing("GET /api/custom-report", "CustomReport");
        Role otherRole = role(92L, "Custom role");
        grant(administrator, existingBusiness);
        RolePermission manual = grant(administrator, unrelated);
        RolePermission otherAssignment = grant(otherRole, existingBusiness);
        seed();
        assertEquals(CURRENT_CATALOG_SIZE + 1, permissions.size());
        assertSame(existingBusiness, permissions.get("GET /negocio/sports"));
        assertEquals("ExistingLabel", existingBusiness.getModel());
        assertSame(unrelated, permissions.get("GET /api/custom-report"));
        assertSame(manual, assignments.get(pair(73L, unrelated.getId())));
        assertSame(otherAssignment, assignments.get(pair(92L, existingBusiness.getId())));
        assertEquals(ADMIN_COUNT + 1,
                assignments.values().stream().filter(a -> a.getRole().getId().equals(73L)).count());
        assertEquals(1, assignments.values().stream().filter(a -> a.getRole().getId().equals(92L)).count());
        verify(permissionRepository, times(CURRENT_CATALOG_SIZE - 1)).save(any(Permission.class));
        verify(rolePermissionRepository, times(CURRENT_CATALOG_SIZE + SHARED_READ_COUNT - 1)).save(any(RolePermission.class));
        verify(roleRepository, never()).save(any(Role.class));
        verify(rolePermissionRepository, never()).deleteAllByRoleId(anyLong());
    }

    @Test
    void preservesExistingUnassignedPermissionsAndUsesTheActualRoleIdRatherThanOne() {
        administrator.setId(607L);
        administrator.setName("aDmInIsTrAdOr");
        EXPECTED.forEach(this::existing);
        seed();
        assertEquals(CURRENT_CATALOG_SIZE, permissions.size());
        EXPECTED.keySet().forEach(key -> {
            var permission = permissions.get(key);
            assertFalse(assignments.containsKey(pair(607L, permission.getId())), key);
            assertFalse(assignments.containsKey(pair(baseUser.getId(), permission.getId())), key);
        });
        assertTrue(assignments.values().stream().anyMatch(a -> a.getRole().getId().equals(607L)));
        verify(permissionRepository, times(CURRENT_CATALOG_SIZE - EXPECTED.size())).save(any(Permission.class));
        verify(rolePermissionRepository, never()).existsByRoleIdAndPermissionId(eq(1L), anyLong());
        verify(roleRepository).findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE);
        verify(roleRepository).findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE);
        verifyNoMoreInteractions(roleRepository);
    }

    @Test
    void upgradesTheOriginalFourteenWithoutChangingExistingGrants() {
        EXPECTED.forEach((key, model) -> {
            if (model.equals("Sport") || model.equals("Team") || model.equals("TeamSport")) {
                grant(administrator, existing(key, model));
            }
        });
        Role otherRole = role(92L, "Otro rol");
        Permission unrelated = existing("GET /api/custom-report", "CustomReport");
        RolePermission otherAssignment = grant(otherRole, unrelated);
        Map<String, RolePermission> before = new LinkedHashMap<>(assignments);
        seed();
        assertEquals(CURRENT_CATALOG_SIZE + 1, permissions.size());
        assertEquals(ADMIN_COUNT, assignments.values().stream()
                .filter(a -> a.getRole().getId().equals(administrator.getId())).count());
        before.forEach((key, value) -> assertSame(value, assignments.get(key)));
        assertSame(otherAssignment, assignments.get(pair(otherRole.getId(), unrelated.getId())));
        verify(permissionRepository, times(CURRENT_CATALOG_SIZE - 14)).save(any(Permission.class));
        verify(permissionRepository, times(5)).save(argThat(p -> p.getModel().equals("Player")));
        verify(permissionRepository, times(4)).save(argThat(p -> p.getModel().equals("PlayerTeam")));
        verify(rolePermissionRepository, times(4)).save(argThat(a ->
                a.getRole().getId().equals(administrator.getId())
                && a.getPermission().getModel().equals("PlayerTeam")));
        verify(rolePermissionRepository, times(5)).save(argThat(a ->
                a.getRole().getId().equals(administrator.getId())
                && a.getPermission().getModel().equals("Player")));
        verify(rolePermissionRepository, never()).deleteAllByRoleId(anyLong());
        clearInvocations(permissionRepository, rolePermissionRepository);
        seed();
        verify(permissionRepository, never()).save(any(Permission.class));
        verify(rolePermissionRepository, never()).save(any(RolePermission.class));
    }

    @Test
    void upgradesTheOriginalNineteenWithOnlyFourPlayerTeamPermissionsIdempotently() {
        EXPECTED.forEach((key, model) -> {
            if (model.equals("Sport") || model.equals("Team") || model.equals("TeamSport")
                    || model.equals("Player")) {
                grant(administrator, existing(key, model));
            }
        });
        Permission unrelated = existing("GET /api/custom-report", "CustomReport");
        Role otherRole = role(92L, "Otro rol");
        RolePermission manual = grant(administrator, unrelated);
        RolePermission otherAssignment = grant(otherRole, unrelated);
        Map<String, Permission> originalPermissions = new LinkedHashMap<>(permissions);
        Map<String, RolePermission> originalAssignments = new LinkedHashMap<>(assignments);
        seed();
        assertEquals(CURRENT_CATALOG_SIZE + 1, permissions.size());
        assertEquals(ADMIN_COUNT + 1, assignments.values().stream()
                .filter(a -> a.getRole().getId().equals(administrator.getId())).count());
        originalPermissions.forEach((key, value) -> assertSame(value, permissions.get(key)));
        originalAssignments.forEach((key, value) -> assertSame(value, assignments.get(key)));
        assertSame(manual, assignments.get(pair(administrator.getId(), unrelated.getId())));
        assertSame(otherAssignment, assignments.get(pair(otherRole.getId(), unrelated.getId())));
        verify(permissionRepository, times(CURRENT_CATALOG_SIZE - 19)).save(any(Permission.class));
        verify(permissionRepository, times(4)).save(argThat(p -> p.getModel().equals("PlayerTeam")));
        verify(rolePermissionRepository, times(4)).save(argThat(a ->
                a.getRole().getId().equals(administrator.getId())
                && a.getPermission().getModel().equals("PlayerTeam")));
        verify(roleRepository, never()).save(any(Role.class));
        verify(rolePermissionRepository, never()).deleteAllByRoleId(anyLong());
        clearInvocations(permissionRepository, rolePermissionRepository);
        seed();
        verify(permissionRepository, never()).save(any(Permission.class));
        verify(rolePermissionRepository, never()).save(any(RolePermission.class));
    }

    @Test
    void missingAdministratorFailsWithoutCreatingRolesPermissionsOrGrants() {
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE)).thenReturn(Optional.empty());
        assertThrows(IllegalStateException.class, this::seed);
        verifyNoInteractions(permissionRepository, rolePermissionRepository);
        verify(roleRepository).findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE);
        verify(roleRepository).findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE);
        verifyNoMoreInteractions(roleRepository);
    }

    @Test
    void aBooleanValueDoesNotAccidentallyEnableTheSeed() {
        assertThrows(IllegalArgumentException.class,
                () -> initializer.run(new DefaultApplicationArguments("--seed-business-permissions=false")));
        verifyNoInteractions(permissionRepository, roleRepository, rolePermissionRepository);
    }

    private void seed() {
        initializer.run(new DefaultApplicationArguments("--seed-business-permissions"));
    }

    @Test
    void userSeedGrantsOwnProfileAndTicketPermissionsAndPreservesRevocation() {
        Role user = role(81L, AuthService.DEFAULT_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(user));
        var arguments = new DefaultApplicationArguments("--seed-own-profile-permissions");

        initializer.run(arguments);
        assertEquals(EXPECTED_USER_PERMISSIONS, permissionModels(EXPECTED_USER_PERMISSIONS));
        assertEquals(EXPECTED_USER_PERMISSIONS.size(), permissions.size());
        assertEquals(EXPECTED_USER_PERMISSIONS.size(), assignments.size());
        assertTrue(assignments.values().stream().allMatch(a -> a.getRole().getId().equals(user.getId())));
        String revokedProfile = pair(user.getId(), permissions.get("GET /negocio/me/profiles").getId());
        String revokedTicketSale = pair(
                user.getId(),
                permissions.get("GET /negocio/ticket-sales/matches").getId());
        String retainedProfile = pair(user.getId(), permissions.get("PUT /negocio/me/profiles").getId());
        String retainedTicketSale = pair(
                user.getId(),
                permissions.get("GET /negocio/ticket-sales/matches/{matchId}/localities").getId());
        assertTrue(assignments.containsKey(revokedProfile));
        assertTrue(assignments.containsKey(revokedTicketSale));
        assertTrue(assignments.containsKey(retainedProfile));
        assertTrue(assignments.containsKey(retainedTicketSale));

        assignments.remove(revokedProfile);
        assignments.remove(revokedTicketSale);
        initializer.run(arguments);
        assertEquals(EXPECTED_USER_PERMISSIONS.size(), permissions.size());
        assertEquals(6, assignments.size());
        assertFalse(assignments.containsKey(revokedProfile));
        assertFalse(assignments.containsKey(revokedTicketSale));
        assertTrue(assignments.containsKey(retainedProfile));
        assertTrue(assignments.containsKey(retainedTicketSale));
        verify(roleRepository, never()).findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE);
    }

    @Test
    void ticketPermissionsAreAssignedOnlyToTheirIntendedRoles() {
        Role user = role(81L, AuthService.DEFAULT_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(user));
        var arguments = new DefaultApplicationArguments(
                "--seed-business-permissions",
                "--seed-own-profile-permissions");

        initializer.run(arguments);

        assertEquals(CURRENT_CATALOG_SIZE + EXPECTED_USER_PERMISSIONS.size(), permissions.size());
        assertEquals(ADMIN_COUNT, assignments.values().stream()
                .filter(a -> a.getRole().getId().equals(administrator.getId())).count());
        assertEquals(EXPECTED_USER_PERMISSIONS.size() + USER_COUNT, assignments.values().stream()
                .filter(a -> a.getRole().getId().equals(user.getId())).count());
        EXPECTED.keySet().stream()
                .filter(key -> key.contains("/ticket-"))
                .forEach(key -> {
                    Permission permission = permissions.get(key);
                    assertTrue(assignments.containsKey(pair(administrator.getId(), permission.getId())));
                    assertFalse(assignments.containsKey(pair(user.getId(), permission.getId())));
                });
        EXPECTED_USER_PERMISSIONS.keySet().stream()
                .forEach(key -> {
                    Permission permission = permissions.get(key);
                    assertTrue(assignments.containsKey(pair(user.getId(), permission.getId())));
                    assertFalse(assignments.containsKey(pair(administrator.getId(), permission.getId())));
                });

        Map<String, Permission> originalPermissions = new LinkedHashMap<>(permissions);
        Map<String, RolePermission> originalAssignments = new LinkedHashMap<>(assignments);
        initializer.run(arguments);
        assertEquals(originalPermissions, permissions);
        assertEquals(originalAssignments, assignments);
    }

    @Test
    void ownProfileSeedRejectsAFlagWithValue() {
        assertThrows(IllegalArgumentException.class,
                () -> initializer.run(new DefaultApplicationArguments("--seed-own-profile-permissions=false")));
        verifyNoInteractions(permissionRepository, roleRepository, rolePermissionRepository);
    }

    @Test
    void teamFollowSeedRegistersOnlyItsFivePermissionsWithTheExpectedRoles() {
        Role user = role(81L, AuthService.DEFAULT_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(user));
        Set<String> userRoutes = Set.of(
                "GET /negocio/me/team-follows/available-teams",
                "GET /negocio/me/team-follows",
                "PUT /negocio/me/team-follows/{teamId}",
                "DELETE /negocio/me/team-follows/{teamId}");
        String adminRoute = "GET /negocio/teams/{teamId}/followers";

        var arguments = new DefaultApplicationArguments("--seed-team-follow-permissions");
        initializer.run(arguments);
        assertEquals(5, permissions.size());
        assertEquals(5, assignments.size());
        userRoutes.forEach(route -> {
            var permission = permissions.get(route);
            assertEquals("HinchaTeamFollow", permission.getModel());
            assertTrue(assignments.containsKey(pair(user.getId(), permission.getId())));
        });
        var adminPermission = permissions.get(adminRoute);
        assertEquals("HinchaTeamFollow", adminPermission.getModel());
        assertTrue(assignments.containsKey(pair(administrator.getId(), adminPermission.getId())));
        assertFalse(assignments.containsKey(pair(user.getId(), adminPermission.getId())));

        clearInvocations(permissionRepository, rolePermissionRepository);
        initializer.run(arguments);
        assertEquals(5, permissions.size());
        assertEquals(5, assignments.size());
        verify(permissionRepository, never()).save(any(Permission.class));
        verifyNoInteractions(rolePermissionRepository);
    }

    @Test
    void teamFollowSeedKeepsRevocationsAndExistingAssignments() {
        Role user = role(81L, AuthService.DEFAULT_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(user));
        var own = existing("GET /negocio/me/team-follows", "ExistingModel");
        var admin = existing("GET /negocio/teams/{teamId}/followers", "HinchaTeamFollow");
        var adminTeams = existing("DELETE /negocio/teams/{id}", "Team");
        var existingGrant = grant(administrator, adminTeams);

        initializer.run(new DefaultApplicationArguments("--seed-team-follow-permissions"));

        assertEquals(6, permissions.size());
        assertEquals(4, assignments.size());
        assertFalse(assignments.containsKey(pair(user.getId(), own.getId())));
        assertFalse(assignments.containsKey(pair(administrator.getId(), admin.getId())));
        assertFalse(assignments.containsKey(pair(user.getId(), adminTeams.getId())));
        assertSame(own, permissions.get("GET /negocio/me/team-follows"));
        assertSame(admin, permissions.get("GET /negocio/teams/{teamId}/followers"));
        assertSame(existingGrant, assignments.get(pair(administrator.getId(), adminTeams.getId())));
    }

    @Test
    void teamFollowSeedRejectsAFlagWithValue() {
        assertThrows(IllegalArgumentException.class,
                () -> initializer.run(new DefaultApplicationArguments("--seed-team-follow-permissions=false")));
        verifyNoInteractions(permissionRepository, roleRepository, rolePermissionRepository);
    }

    @Test
    void directChatSeedGrantsOnlyItsSixHttpPermissionsAndPreservesRevocation() {
        var user = role(81L, AuthService.DEFAULT_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(user));
        var args = new DefaultApplicationArguments("--seed-direct-chat-permissions");
        var expected = Map.of(
                "POST /comunicacion/me/chat/conversations", "DirectChat",
                "GET /comunicacion/me/chat/conversations", "DirectChat",
                "GET /comunicacion/me/chat/conversations/{conversationId}/messages", "DirectChat",
                "POST /comunicacion/me/chat/socket-ticket", "DirectChat",
                "PUT /comunicacion/me/chat/conversations/{conversationId}/read", "DirectChat",
                "GET /comunicacion/me/chat/conversations/{conversationId}/peer-photo", "DirectChat");

        initializer.run(args);
        assertEquals(6, permissions.size());
        assertEquals(6, assignments.size());
        assertEquals(expected, permissionModels(expected));
        for (var permission : permissions.values()) {
            assertTrue(assignments.containsKey(pair(user.getId(), permission.getId())));
        }

        var revoked = pair(user.getId(), permissions.get("POST /comunicacion/me/chat/conversations").getId());
        assignments.remove(revoked);
        var remaining = new LinkedHashMap<>(assignments);
        clearInvocations(permissionRepository, rolePermissionRepository);
        initializer.run(args);
        assertEquals(remaining, assignments);
        assertEquals(expected, permissionModels(expected));
        verify(permissionRepository, never()).save(any(Permission.class));
        verifyNoInteractions(rolePermissionRepository);
        verify(roleRepository, never()).findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE);
    }

    @Test
    void directChatInboxUpgradeCreatesOnlyTheTwoNewGrants() {
        var user = role(81L, AuthService.DEFAULT_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(user));
        var revoked = existing("POST /comunicacion/me/chat/conversations", "DirectChat");
        var list = existing("GET /comunicacion/me/chat/conversations", "DirectChat");
        var history = existing("GET /comunicacion/me/chat/conversations/{conversationId}/messages", "DirectChat");
        var listGrant = grant(user, list);
        var historyGrant = grant(user, history);
        var ticket = existing("POST /comunicacion/me/chat/socket-ticket", "DirectChat");

        initializer.run(new DefaultApplicationArguments("--seed-direct-chat-permissions"));

        for (String route : List.of("PUT /comunicacion/me/chat/conversations/{conversationId}/read",
                "GET /comunicacion/me/chat/conversations/{conversationId}/peer-photo")) {
            assertTrue(assignments.containsKey(pair(user.getId(), permissions.get(route).getId())));
        }
        assertFalse(assignments.containsKey(pair(user.getId(), ticket.getId())));
        assertFalse(assignments.containsKey(pair(user.getId(), revoked.getId())));
        assertSame(listGrant, assignments.get(pair(user.getId(), list.getId())));
        assertSame(historyGrant, assignments.get(pair(user.getId(), history.getId())));
        verify(permissionRepository, times(2)).save(any(Permission.class));
        verify(rolePermissionRepository, times(2)).save(any(RolePermission.class));
    }

    @Test
    void directChatSeedRejectsAFlagWithValue() {
        assertThrows(IllegalArgumentException.class,
                () -> initializer.run(new DefaultApplicationArguments("--seed-direct-chat-permissions=false")));
        verifyNoInteractions(permissionRepository, roleRepository, rolePermissionRepository);
    }

    @Test
    void ticketSalesSeedOnlyGrantsNewTicketPermissionsToTheExpectedRoles() {
        var user = role(81L, AuthService.DEFAULT_ROLE);
        var administrator = role(82L, AuthService.ADMIN_ROLE);
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)).thenReturn(Optional.of(user));
        when(roleRepository.findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE)).thenReturn(Optional.of(administrator));
        var revoked = existing("GET /negocio/me/ticket-reservations", "TicketReservation");
        var args = new DefaultApplicationArguments("--seed-ticket-sales-permissions");
        initializer.run(args);
        assertEquals(15, permissions.size());
        assertEquals(14, assignments.size());
        assertFalse(assignments.containsKey(pair(user.getId(), revoked.getId())));
        for (var key : permissions.keySet()) {
            if (key.equals("GET /negocio/me/ticket-reservations")) continue;
            var permission = permissions.get(key);
            var role = key.contains("/negocio/matches/") ? administrator : user;
            assertTrue(assignments.containsKey(pair(role.getId(), permission.getId())), key);
        }
        initializer.run(args);
        assertEquals(14, assignments.size());
        assertFalse(permissions.containsKey("GET /negocio/me/profiles"));
    }

    @Test
    void completeSeedPreservesRevocationsAndSeparatesChatBettingAndTracking() {
        var revoked = existing("GET /comunicacion/me/chat/conversations", "DirectChat");
        var variant = existing("PATCH /negocio/matches/{id}/betting", "MatchBetting");
        when(permissionRepository.findAllByMethodIgnoreCase("PATCH")).thenReturn(List.of(variant));
        initializer.run(new DefaultApplicationArguments("--seed-sportmanager-permissions"));
        assertFalse(assignments.containsKey(pair(baseUser.getId(), revoked.getId())));
        assertFalse(permissions.containsKey("PATCH /negocio/matches/{matchId}/betting"));
        var chat = permissions.get("POST /comunicacion/me/chat/socket-ticket");
        assertTrue(assignments.containsKey(pair(baseUser.getId(), chat.getId())));
        assertFalse(assignments.containsKey(pair(administrator.getId(), chat.getId())));
        var tracking = permissions.get("GET /negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/stream");
        assertTrue(assignments.containsKey(pair(baseUser.getId(), tracking.getId())));
        assertTrue(assignments.containsKey(pair(administrator.getId(), tracking.getId())));
        var payment = permissions.get("POST /negocio/fans/{fanId}/payment-methods");
        assertTrue(assignments.containsKey(pair(baseUser.getId(), payment.getId())));
        assertFalse(assignments.containsKey(pair(administrator.getId(), payment.getId())));
        var sale = permissions.get("PATCH /negocio/matches/{matchId}/ticket-sale");
        assertTrue(assignments.containsKey(pair(administrator.getId(), sale.getId())));
        assertFalse(assignments.containsKey(pair(baseUser.getId(), sale.getId())));
    }

    private Map<String, String> permissionModels(Map<String, String> expected) {
        Map<String, String> result = new LinkedHashMap<>();
        expected.keySet().forEach(key -> {
            Permission permission = permissions.get(key);
            if (permission != null) {
                result.put(key, permission.getModel());
            }
        });
        return result;
    }

    private Permission existing(String key, String model) {
        String[] parts = key.split(" ", 2);
        Permission permission = new Permission();
        permission.setId(nextId++);
        permission.setMethod(parts[0]);
        permission.setUrl(parts[1]);
        permission.setModel(model);
        permissions.put(key, permission);
        return permission;
    }

    private RolePermission grant(Role role, Permission permission) {
        RolePermission assignment = new RolePermission();
        assignment.setId(nextId++);
        assignment.setRole(role);
        assignment.setPermission(permission);
        assignments.put(pair(role.getId(), permission.getId()), assignment);
        return assignment;
    }

    private static Role role(Long id, String name) {
        Role role = new Role();
        role.setId(id);
        role.setName(name);
        return role;
    }

    private static String pair(Long roleId, Long permissionId) {
        return roleId + ":" + permissionId;
    }
}
