package com.statesync.workspace;

import com.statesync.auth.JwtService;
import com.statesync.workspace.MembersService.MemberView;
import com.statesync.workspace.MembersService.UpdateMemberRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/workspaces")
public class MembersController {

    private final MembersService membersService;

    public MembersController(MembersService membersService) {
        this.membersService = membersService;
    }

    @GetMapping("/{id}/members")
    public List<MemberView> listMembers(Authentication authentication, @PathVariable UUID id) {
        UUID userId = JwtService.requireUserId(authentication);
        return membersService.listMembers(id, userId);
    }

    @PutMapping("/{id}/members")
    public List<MemberView> updateMember(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateMemberRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        return membersService.updateMember(id, userId, request);
    }

    @DeleteMapping("/{id}/members/{memberUserId}")
    public List<MemberView> removeMember(
            Authentication authentication,
            @PathVariable UUID id,
            @PathVariable UUID memberUserId) {
        UUID userId = JwtService.requireUserId(authentication);
        return membersService.removeMember(id, userId, memberUserId);
    }
}
