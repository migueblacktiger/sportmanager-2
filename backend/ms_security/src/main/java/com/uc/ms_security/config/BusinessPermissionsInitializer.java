package com.uc.ms_security.config;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.uc.ms_security.entity.Permission;
import com.uc.ms_security.entity.Role;
import com.uc.ms_security.entity.RolePermission;
import com.uc.ms_security.repository.PermissionRepository;
import com.uc.ms_security.repository.RolePermissionRepository;
import com.uc.ms_security.repository.RoleRepository;
import com.uc.ms_security.service.AuthService;

import lombok.RequiredArgsConstructor;

/** Explicit, additive bootstrap for the business API permission catalog. */
@Component
@RequiredArgsConstructor
@Order(3)
public class BusinessPermissionsInitializer implements ApplicationRunner {

    private static final String OPTION = "seed-business-permissions";
    private static final String PLATFORM_OPTION = "seed-sportmanager-permissions";
    private static final String REPAIR_OPTION = "repair-sportmanager-role-permissions";
    private static final Map<String, Set<String>> ADMIN_SECURITY_ROUTES = Map.ofEntries(
            Map.entry("/api/users", Set.of("GET", "POST")),
            Map.entry("/api/users/{}", Set.of("GET", "PUT", "DELETE")),
            Map.entry("/api/users/{}/detail", Set.of("GET")),
            Map.entry("/api/users/{}/detail-with-sessions", Set.of("GET")),
            Map.entry("/api/users/{}/detail-with-roles", Set.of("GET")),
            Map.entry("/api/users/{}/sessions", Set.of("GET")),
            Map.entry("/api/users/{}/sessions/{}", Set.of("GET", "DELETE")),
            Map.entry("/api/profiles", Set.of("GET", "POST")),
            Map.entry("/api/profiles/{}", Set.of("GET", "PUT", "DELETE")),
            Map.entry("/api/roles", Set.of("GET", "POST")),
            Map.entry("/api/roles/{}", Set.of("GET", "PUT", "DELETE")),
            Map.entry("/api/permissions", Set.of("GET", "POST")),
            Map.entry("/api/permissions/{}", Set.of("GET", "PUT", "DELETE")),
            Map.entry("/api/user-roles", Set.of("GET", "POST")),
            Map.entry("/api/user-roles/users/{}", Set.of("GET")),
            Map.entry("/api/user-roles/roles/{}", Set.of("GET")),
            Map.entry("/api/user-roles/{}/{}", Set.of("DELETE")),
            Map.entry("/api/role-permissions", Set.of("GET", "POST")),
            Map.entry("/api/role-permissions/roles/{}", Set.of("GET", "PUT")),
            Map.entry("/api/role-permissions/{}/{}", Set.of("DELETE"))
    );
    private static final String OWN_PROFILES_OPTION = "seed-own-profile-permissions";
    private static final String TEAM_FOLLOWS_OPTION = "seed-team-follow-permissions";
    private static final String DIRECT_CHAT_OPTION = "seed-direct-chat-permissions";
    private static final List<Definition> OWN_PROFILE_PERMISSIONS = List.of(
            new Definition("OwnProfiles", "/negocio/me/profiles", "GET"),
            new Definition("OwnProfiles", "/negocio/me/profiles", "PUT"),
            new Definition("TicketSale", "/negocio/ticket-sales/matches", "GET"),
            new Definition("TicketSale", "/negocio/ticket-sales/matches/{matchId}/localities", "GET"),
            new Definition(
                    "TicketReservation",
                    "/negocio/ticket-sales/matches/{matchId}/reservations",
                    "POST"),
            new Definition("TicketReservation", "/negocio/me/ticket-reservations", "GET"),
            new Definition("TicketReservation", "/negocio/me/ticket-reservations/{reservationId}", "GET"),
            new Definition(
                    "TicketReservation",
                    "/negocio/me/ticket-reservations/{reservationId}/cancel",
                    "PATCH")
    );
    private static final String TICKET_SALES_OPTION = "seed-ticket-sales-permissions";
    private static final List<Definition> TICKET_USER_PERMISSIONS = List.of(
            new Definition("TicketSale", "/negocio/me/ticket-payment-methods", "GET"),
            new Definition("TicketSale", "/negocio/me/ticket-reservations/{reservationId}/checkout", "POST"),
            new Definition("TicketSale", "/negocio/me/ticket-reservations/{reservationId}/payment", "GET"),
            new Definition("TicketSale", "/negocio/me/tickets", "GET")
    );
    private static final Definition TICKET_SETUP_PERMISSION =
            new Definition("MatchTicketInventory", "/negocio/matches/{matchId}/ticket-sale", "GET");
    private static final Definition SOLD_TICKETS_PERMISSION =
            new Definition("TicketSale", "/negocio/matches/{matchId}/sold-tickets", "GET");
    private static final List<Definition> USER_TEAM_FOLLOW_PERMISSIONS = List.of(
            new Definition("HinchaTeamFollow", "/negocio/me/team-follows/available-teams", "GET"),
            new Definition("HinchaTeamFollow", "/negocio/me/team-follows", "GET"),
            new Definition("HinchaTeamFollow", "/negocio/me/team-follows/{teamId}", "PUT"),
            new Definition("HinchaTeamFollow", "/negocio/me/team-follows/{teamId}", "DELETE")
    );
    private static final Definition ADMIN_TEAM_FOLLOW_PERMISSION =
            new Definition("HinchaTeamFollow", "/negocio/teams/{teamId}/followers", "GET");
    private static final List<Definition> DIRECT_CHAT_PERMISSIONS = List.of(
            new Definition("DirectChat", "/comunicacion/me/chat/conversations", "POST"),
            new Definition("DirectChat", "/comunicacion/me/chat/conversations", "GET"),
            new Definition("DirectChat", "/comunicacion/me/chat/conversations/{conversationId}/messages", "GET"),
            new Definition("DirectChat", "/comunicacion/me/chat/socket-ticket", "POST"),
            new Definition("DirectChat", "/comunicacion/me/chat/conversations/{conversationId}/read", "PUT"),
            new Definition("DirectChat", "/comunicacion/me/chat/conversations/{conversationId}/peer-photo", "GET")
    );
    private static final List<Definition> CATALOG = List.of(
            new Definition("Sport", "/negocio/sports", "POST"),
            new Definition("Sport", "/negocio/sports", "GET"),
            new Definition("Sport", "/negocio/sports/{id}", "GET"),
            new Definition("Sport", "/negocio/sports/{id}", "PATCH"),
            new Definition("Sport", "/negocio/sports/{id}", "DELETE"),
            new Definition("Team", "/negocio/teams", "POST"),
            new Definition("Team", "/negocio/teams", "GET"),
            new Definition("Team", "/negocio/teams/{id}", "GET"),
            new Definition("Team", "/negocio/teams/{id}", "PATCH"),
            new Definition("Team", "/negocio/teams/{id}", "DELETE"),
            new Definition("TeamSport", "/negocio/team-sports", "POST"),
            new Definition("TeamSport", "/negocio/team-sports/teams/{teamId}", "GET"),
            new Definition("TeamSport", "/negocio/team-sports/sports/{sportId}", "GET"),
            new Definition("TeamSport", "/negocio/team-sports/{teamId}/{sportId}", "DELETE"),
            new Definition("Player", "/negocio/players", "POST"),
            new Definition("Player", "/negocio/players", "GET"),
            new Definition("Player", "/negocio/players/{id}", "GET"),
            new Definition("Player", "/negocio/players/{id}", "PATCH"),
            new Definition("Player", "/negocio/players/{id}", "DELETE"),
            new Definition("Skill", "/negocio/habilidades", "POST"),
            new Definition("Skill", "/negocio/habilidades", "GET"),
            new Definition("Skill", "/negocio/habilidades/{id}", "GET"),
            new Definition("Skill", "/negocio/habilidades/{id}", "PATCH"),
            new Definition("Skill", "/negocio/habilidades/{id}", "DELETE"),
            new Definition("PlayerSkill", "/negocio/player-skills", "POST"),
            new Definition("PlayerSkill", "/negocio/player-skills/players/{playerId}", "GET"),
            new Definition("PlayerSkill", "/negocio/player-skills/skills/{skillId}", "GET"),
            new Definition("PlayerSkill", "/negocio/player-skills/{playerId}/{skillId}", "DELETE"),
            new Definition("PlayerTeam", "/negocio/player-teams", "POST"),
            new Definition("PlayerTeam", "/negocio/player-teams/teams/{teamId}", "GET"),
            new Definition("PlayerTeam", "/negocio/player-teams/players/{playerId}", "GET"),
            new Definition("PlayerTeam", "/negocio/player-teams/{id}/finish", "PATCH"),
            new Definition("Tournament", "/negocio/tournaments", "POST"),
            new Definition("Tournament", "/negocio/tournaments", "GET"),
            new Definition("Tournament", "/negocio/tournaments/{id}", "GET"),
            new Definition("Tournament", "/negocio/tournaments/{id}", "PATCH"),
            new Definition("Tournament", "/negocio/tournaments/{id}", "DELETE"),
            new Definition("TournamentRegistration", "/negocio/tournaments/{tournamentId}/registrations", "POST"),
            new Definition("TournamentRegistration", "/negocio/tournaments/{tournamentId}/registrations", "GET"),
            new Definition("TournamentRegistration", "/negocio/teams/{teamId}/registrations", "GET"),
            new Definition("TournamentRegistration", "/negocio/tournaments/{tournamentId}/registrations/{teamId}", "DELETE"),
            new Definition("TournamentOverview", "/negocio/tournaments/{tournamentId}/overview", "GET"),
            new Definition("MatchResult", "/negocio/tournaments/{tournamentId}/matches/{matchId}/result", "POST"),
            new Definition("MatchResult", "/negocio/tournaments/{tournamentId}/matches/{matchId}/result", "GET"),
            new Definition("MatchResult", "/negocio/tournaments/{tournamentId}/matches/{matchId}/result", "PATCH"),
            new Definition("MatchAnnotation", "/negocio/tournaments/{tournamentId}/matches/{matchId}/annotations", "POST"),
            new Definition("MatchAnnotation", "/negocio/tournaments/{tournamentId}/matches/{matchId}/annotations", "GET"),
            new Definition("MatchAnnotation", "/negocio/tournaments/{tournamentId}/matches/{matchId}/annotations/{id}", "GET"),
            new Definition("MatchAnnotation", "/negocio/tournaments/{tournamentId}/matches/{matchId}/annotations/{id}", "PATCH"),
            new Definition("MatchAnnotation", "/negocio/tournaments/{tournamentId}/matches/{matchId}/annotations/{id}", "DELETE"),
            new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/phases/{phaseId}/matches", "POST"),
            new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/phases/{phaseId}/matches", "GET"),
            new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/matches", "GET"),
            new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/matches/{id}", "GET"),
            new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/matches/{id}", "PATCH"),
            new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/matches/{id}", "DELETE"),
            new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/matches/{id}/status", "PATCH"),
            new Definition("MatchAttendance", "/negocio/matches/{matchId}/attendances", "POST"),
            new Definition("MatchAttendance", "/negocio/matches/{matchId}/attendances", "GET"),
            new Definition("MatchAttendance", "/negocio/matches/{matchId}/attendances/{fanId}", "DELETE"),
            new Definition("MatchAudience", "/negocio/matches/{matchId}/audiences/tickets", "POST"),
            new Definition("MatchAudience", "/negocio/matches/{matchId}/audiences/tickets", "GET"),
            new Definition("MatchAudience", "/negocio/matches/{matchId}/audiences/tickets/{fanId}", "DELETE"),
            new Definition("MatchAudience", "/negocio/matches/{matchId}/audiences/bets", "POST"),
            new Definition("MatchAudience", "/negocio/matches/{matchId}/audiences/bets", "GET"),
            new Definition("MatchAudience", "/negocio/matches/{matchId}/audiences/bets/{fanId}", "DELETE"),
            new Definition("Venue", "/negocio/venues", "POST"),
            new Definition("Venue", "/negocio/venues", "GET"),
            new Definition("Venue", "/negocio/venues/{id}", "GET"),
            new Definition("Venue", "/negocio/venues/{id}", "PATCH"),
            new Definition("Venue", "/negocio/venues/{id}", "DELETE"),
            new Definition("TournamentVenue", "/negocio/tournaments/{tournamentId}/venues", "POST"),
            new Definition("TournamentVenue", "/negocio/tournaments/{tournamentId}/venues", "GET"),
            new Definition("TournamentVenue", "/negocio/venues/{venueId}/tournaments", "GET"),
            new Definition("TournamentVenue", "/negocio/tournaments/{tournamentId}/venues/{venueId}", "DELETE"),
            new Definition("VenueLocality", "/negocio/venues/{venueId}/localities", "POST"),
            new Definition("VenueLocality", "/negocio/venues/{venueId}/localities", "GET"),
            new Definition("VenueLocality", "/negocio/venues/{venueId}/localities/{localityId}", "GET"),
            new Definition("VenueLocality", "/negocio/venues/{venueId}/localities/{localityId}", "PATCH"),
            new Definition("VenueLocality", "/negocio/venues/{venueId}/localities/{localityId}", "DELETE"),
            new Definition("FinalPhase", "/negocio/tournaments/{tournamentId}/final-phases", "POST"),
            new Definition("FinalPhase", "/negocio/tournaments/{tournamentId}/final-phases", "GET"),
            new Definition("FinalPhase", "/negocio/tournaments/{tournamentId}/final-phases/{id}", "GET"),
            new Definition("FinalPhase", "/negocio/tournaments/{tournamentId}/final-phases/{id}/matches", "GET"),
            new Definition("FinalPhase", "/negocio/tournaments/{tournamentId}/final-phases/{id}", "PATCH"),
            new Definition("FinalPhase", "/negocio/tournaments/{tournamentId}/final-phases/{id}", "DELETE"),
            new Definition("Match", "/negocio/phases/{phaseId}/matches", "POST"),
            new Definition("Match", "/negocio/phases/{phaseId}/matches", "GET"),
            new Definition("Match", "/negocio/matches/{id}", "GET"),
            new Definition("Match", "/negocio/matches/{id}", "DELETE"),
            new Definition("MatchTicketInventory", "/negocio/matches/{matchId}/ticket-sale", "PATCH"),
            new Definition(
                    "MatchTicketInventory",
                    "/negocio/matches/{matchId}/ticket-localities/{localityId}",
                    "PUT"),
            new Definition("MatchTicketInventory", "/negocio/matches/{matchId}/ticket-localities", "GET"),
            new Definition("CompetitionGroup", "/negocio/tournaments/{tournamentId}/phases/{phaseId}/groups", "POST"),
            new Definition("CompetitionGroup", "/negocio/tournaments/{tournamentId}/phases/{phaseId}/groups", "GET"),
            new Definition("CompetitionGroup", "/negocio/groups/{id}", "GET"),
            new Definition("CompetitionGroup", "/negocio/groups/{id}", "PATCH"),
            new Definition("CompetitionGroup", "/negocio/groups/{id}", "DELETE"),
            new Definition("TournamentPhase", "/negocio/tournaments/{tournamentId}/phases", "POST"),
            new Definition("TournamentPhase", "/negocio/tournaments/{tournamentId}/phases", "GET"),
            new Definition("TournamentPhase", "/negocio/phases/{id}", "GET"),
            new Definition("TournamentPhase", "/negocio/phases/{id}", "PATCH"),
            new Definition("TournamentPhase", "/negocio/phases/{id}", "DELETE"),
            new Definition("GroupTeam", "/negocio/groups/{groupId}/teams", "POST"),
            new Definition("GroupTeam", "/negocio/groups/{groupId}/teams", "GET"),
            new Definition("GroupTeam", "/negocio/groups/{groupId}/teams/{teamId}", "DELETE"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking", "POST"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking", "GET"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/eligible-players", "GET"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/participants", "PUT"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/ball", "PUT"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/positions", "POST"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/positions", "GET"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/stream", "GET"),
            new Definition("MatchTracking", "/negocio/tournaments/{tournamentId}/matches/{matchId}/tracking/finish", "PATCH"),
            new Definition("PaymentMethod", "/negocio/fans/{fanId}/payment-methods", "POST"),
            new Definition("PaymentMethod", "/negocio/fans/{fanId}/payment-methods", "GET"),
            new Definition("PaymentMethod", "/negocio/fans/{fanId}/payment-methods/{id}", "GET"),
            new Definition("PaymentMethod", "/negocio/fans/{fanId}/payment-methods/{id}", "PATCH"),
            new Definition("PaymentMethod", "/negocio/fans/{fanId}/payment-methods/{id}", "DELETE"),
            new Definition("MatchBetting", "/negocio/betting/matches", "GET"),
            new Definition("MatchBetting", "/negocio/matches/{matchId}/betting", "POST"),
            new Definition("MatchBetting", "/negocio/matches/{matchId}/betting", "GET"),
            new Definition("MatchBetting", "/negocio/matches/{matchId}/betting", "PATCH"),
            new Definition("MatchBetting", "/negocio/matches/{matchId}/bets", "GET"),
            new Definition("Bet", "/negocio/fans/{fanId}/bets", "POST"),
            new Definition("Bet", "/negocio/fans/{fanId}/bets", "GET"),
            new Definition("Bet", "/negocio/fans/{fanId}/bets/{id}", "GET"),
            new Definition("Bet", "/negocio/fans/{fanId}/bets/{id}", "PATCH"),
            new Definition("BetSettlement", "/negocio/fans/{fanId}/bet-settlements", "GET"),
            new Definition("BetSettlement", "/negocio/fans/{fanId}/bets/{id}/settlement", "GET"),
            new Definition("BetSettlement", "/negocio/fans/{fanId}/bets/{id}/cancel", "PATCH"),
            new Definition("BetNotification", "/negocio/fans/{fanId}/bet-notifications", "GET"),
            new Definition("BetNotification", "/negocio/fans/{fanId}/bet-notifications/{id}/read", "PATCH"),
            new Definition("BetSettlement", "/negocio/matches/{matchId}/bets/settlements", "GET"),
            new Definition("BetSettlement", "/negocio/matches/{matchId}/bets/settlement", "POST")
    );

    private final PermissionRepository permissionRepository;
    private final RoleRepository roleRepository;
    private final RolePermissionRepository rolePermissionRepository;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (args.containsOption(REPAIR_OPTION)) {
            validateFlag(args, REPAIR_OPTION);
            repairRolePermissions();
        }
        if (args.containsOption(OWN_PROFILES_OPTION)) {
            validateFlag(args, OWN_PROFILES_OPTION);
            seedNewUserPermissions(OWN_PROFILE_PERMISSIONS);
        }
        if (args.containsOption(TEAM_FOLLOWS_OPTION)) {
            validateFlag(args, TEAM_FOLLOWS_OPTION);
            seedTeamFollowPermissions();
        }
        if (args.containsOption(DIRECT_CHAT_OPTION)) {
            validateFlag(args, DIRECT_CHAT_OPTION);
            seedNewUserPermissions(DIRECT_CHAT_PERMISSIONS);
        }
        if (args.containsOption(TICKET_SALES_OPTION)) {
            validateFlag(args, TICKET_SALES_OPTION);
            seedTicketSalesPermissions();
        }
        if (args.containsOption(PLATFORM_OPTION)) {
            validateFlag(args, PLATFORM_OPTION);
            seedNewUserPermissions(OWN_PROFILE_PERMISSIONS);
            seedTeamFollowPermissions();
            seedNewUserPermissions(DIRECT_CHAT_PERMISSIONS);
            seedTicketSalesPermissions();
            seedBusinessPermissions();
        } else if (args.containsOption(OPTION)) {
            validateFlag(args, OPTION);
            seedBusinessPermissions();
        }
    }

    private void repairRolePermissions() {
        Role user = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE).orElseThrow();
        Role administrator = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE).orElseThrow();
        for (RolePermission assignment : rolePermissionRepository.findAllByRoleId(user.getId())) {
            Permission permission = assignment.getPermission();
            String path = permission.getUrl();
            String method = permission.getMethod().toUpperCase(Locale.ROOT);
            // Also recognize concrete numeric IDs, as the remote permission check does.
            String route = normalizedPath(path).replaceAll("(?<=/)[0-9]+(?=/|$)", "{}");
            if (ADMIN_SECURITY_ROUTES.getOrDefault(route, Set.of()).contains(method)) {
                rolePermissionRepository.delete(assignment);
            }
        }
        ensureReviewedGrant(user, new Definition("Tournament", "/negocio/tournaments", "GET"));
        ensureReviewedGrant(user, new Definition("MatchManagement", "/negocio/tournaments/{tournamentId}/matches", "GET"));
        ensureReviewedGrant(administrator, new Definition("UserRole", "/api/user-roles/users/{userId}", "GET"));
        ensureReviewedGrant(administrator, new Definition("UserRole", "/api/user-roles/roles/{roleId}", "GET"));
    }

    private void ensureReviewedGrant(Role role, Definition definition) {
        List<Permission> equivalents = permissionRepository.findAllByMethodIgnoreCase(definition.method()).stream()
                .filter(permission -> normalizedPath(permission.getUrl()).equals(normalizedPath(definition.url())))
                .toList();
        if (equivalents.stream().anyMatch(permission ->
                rolePermissionRepository.existsByRoleIdAndPermissionId(role.getId(), permission.getId()))) return;
        Permission permission = permissionRepository.findByUrlAndMethod(definition.url(), definition.method())
                .orElseGet(() -> equivalents.isEmpty() ? createPermission(definition) : equivalents.getFirst());
        if (!rolePermissionRepository.existsByRoleIdAndPermissionId(role.getId(), permission.getId())) grant(role, permission);
    }

    private void seedTicketSalesPermissions() {
        var user = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE).orElseThrow();
        var administrator = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE).orElseThrow();
        for (Definition definition : OWN_PROFILE_PERMISSIONS) {
            if (!definition.model().equals("OwnProfiles")) grantNewPermission(user, definition);
        }
        for (Definition definition : TICKET_USER_PERMISSIONS) grantNewPermission(user, definition);
        for (Definition definition : CATALOG) {
            if (definition.model().equals("MatchTicketInventory")) grantNewPermission(administrator, definition);
        }
        grantNewPermission(administrator, TICKET_SETUP_PERMISSION);
        grantNewPermission(administrator, SOLD_TICKETS_PERMISSION);
    }

    private void seedBusinessPermissions() {
        // Use the same lock order as the other scoped seeders.
        Role user = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)
                .orElseThrow(() -> new IllegalStateException("No existe el rol base Usuario"));
        Role administrator = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE)
                .orElseThrow(() -> new IllegalStateException("No existe el rol base Administrador"));
        for (Definition definition : CATALOG) {
            boolean personal = definition.url().startsWith("/negocio/fans/")
                    || definition.url().equals("/negocio/betting/matches");
            boolean sharedRead = definition.method().equals("GET")
                    && (definition.url().equals("/negocio/tournaments")
                    || definition.url().equals("/negocio/tournaments/{tournamentId}/matches")
                    || (definition.model().equals("MatchTracking") && !definition.url().endsWith("/eligible-players")));
            if (personal) {
                grantNewPermission(user, definition);
            } else if (sharedRead) {
                grantNewPermission(administrator, definition, user);
            } else {
                grantNewPermission(administrator, definition);
            }
        }
    }

    private void seedNewUserPermissions(List<Definition> definitions) {
        Role user = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)
                .orElseThrow(() -> new IllegalStateException(
                        "No existe el rol base Usuario; revisa la inicializacion de seguridad"));
        for (Definition definition : definitions) {
            grantNewPermission(user, definition);
        }
    }

    private void seedTeamFollowPermissions() {
        Role user = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.DEFAULT_ROLE)
                .orElseThrow(() -> new IllegalStateException(
                        "No existe el rol base Usuario; revisa la inicializacion de seguridad"));
        Role administrator = roleRepository.findByNameIgnoreCaseForUpdate(AuthService.ADMIN_ROLE)
                .orElseThrow(() -> new IllegalStateException(
                        "No existe el rol base Administrador; revisa la inicializacion de seguridad"));

        for (Definition definition : USER_TEAM_FOLLOW_PERMISSIONS) {
            grantNewPermission(user, definition);
        }
        grantNewPermission(administrator, ADMIN_TEAM_FOLLOW_PERMISSION);
    }

    private void grantNewPermission(Role role, Definition definition, Role... additionalRoles) {
        // Grant only when introducing the permission. Existing permissions may have been revoked.
        if (permissionRepository.findByUrlAndMethod(definition.url(), definition.method()).isPresent()) return;
        String pattern = normalizedPath(definition.url());
        if (permissionRepository.findAllByMethodIgnoreCase(definition.method()).stream()
                .anyMatch(permission -> normalizedPath(permission.getUrl()).equals(pattern))) return;
        Permission permission = createPermission(definition);
        grant(role, permission);
        for (Role additionalRole : additionalRoles) grant(additionalRole, permission);
    }

    private static String normalizedPath(String path) {
        return path.replaceAll("\\{[^{}]+\\}", "{}");
    }

    private static void validateFlag(ApplicationArguments args, String option) {
        List<String> values = args.getOptionValues(option);
        if (values != null && !values.isEmpty()) {
            throw new IllegalArgumentException("Usa --" + option + " sin valor");
        }
    }

    private Permission createPermission(Definition definition) {
        Permission permission = new Permission();
        permission.setModel(definition.model());
        permission.setUrl(definition.url());
        permission.setMethod(definition.method());
        return permissionRepository.save(permission);
    }

    private void grant(Role role, Permission permission) {
        RolePermission assignment = new RolePermission();
        assignment.setRole(role);
        assignment.setPermission(permission);
        rolePermissionRepository.save(assignment);
    }

    private record Definition(String model, String url, String method) {
    }
}
