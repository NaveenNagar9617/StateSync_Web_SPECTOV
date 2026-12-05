package com.statesync.auth;

import com.statesync.auth.AuthDtos.AuthResponse;
import com.statesync.auth.AuthDtos.DeviceSummary;
import com.statesync.auth.AuthDtos.LoginRequest;
import com.statesync.auth.AuthDtos.RegisterRequest;
import com.statesync.auth.AuthDtos.UserSummary;
import com.statesync.common.ApiException;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final AppUserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthService(
            AppUserRepository userRepository,
            DeviceRepository deviceRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService) {
        this.userRepository = userRepository;
        this.deviceRepository = deviceRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String email = normalizeEmail(req.email());
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw ApiException.conflict("An account with this email already exists");
        }
        AppUser user = new AppUser(
                UUID.randomUUID(),
                email,
                passwordEncoder.encode(req.password()),
                Instant.now());
        userRepository.save(user);

        DeviceSummary deviceSummary = null;
        if (req.deviceName() != null && !req.deviceName().isBlank()) {
            Device device = createOrReuseDevice(user.getId(), req.deviceName(), req.deviceId());
            deviceSummary = DeviceSummary.from(device);
        }
        String token = jwtService.issueToken(user);
        return new AuthResponse(token, new UserSummary(user.getId(), user.getEmail()), deviceSummary);
    }

    @Transactional
    public AuthResponse login(LoginRequest req) {
        String email = normalizeEmail(req.email());
        AppUser user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.unauthorized("Invalid email or password"));
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw ApiException.unauthorized("Invalid email or password");
        }

        DeviceSummary deviceSummary = null;
        if (req.deviceId() != null || (req.deviceName() != null && !req.deviceName().isBlank())) {
            Device device = createOrReuseDevice(user.getId(), req.deviceName(), req.deviceId());
            deviceSummary = DeviceSummary.from(device);
        }
        String token = jwtService.issueToken(user);
        return new AuthResponse(token, new UserSummary(user.getId(), user.getEmail()), deviceSummary);
    }

    @Transactional(readOnly = true)
    public UserSummary getUser(UUID userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.unauthorized("User not found"));
        return new UserSummary(user.getId(), user.getEmail());
    }

    @Transactional
    public Device createOrReuseDevice(UUID userId, String rawName, UUID requestedDeviceId) {
        Instant now = Instant.now();
        String trimmedName = (rawName == null || rawName.isBlank()) ? "Web Browser" : rawName.trim();
        if (trimmedName.length() > 120) {
            trimmedName = trimmedName.substring(0, 120);
        }

        if (requestedDeviceId != null) {
            Device existing = deviceRepository.findById(requestedDeviceId).orElse(null);
            if (existing != null) {
                if (!existing.getUserId().equals(userId)) {
                    // Do not steal another user's device id; issue a new device for this user
                    Device fresh = new Device(UUID.randomUUID(), userId, trimmedName, now, 0);
                    return deviceRepository.save(fresh);
                }
                if (rawName != null && !rawName.isBlank()) {
                    existing.setName(trimmedName);
                }
                existing.setLastSeenAt(now);
                return deviceRepository.save(existing);
            }
            Device created = new Device(requestedDeviceId, userId, trimmedName, now, 0);
            return deviceRepository.save(created);
        }

        Device created = new Device(UUID.randomUUID(), userId, trimmedName, now, 0);
        return deviceRepository.save(created);
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
