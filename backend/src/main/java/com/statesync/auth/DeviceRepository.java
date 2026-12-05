package com.statesync.auth;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DeviceRepository extends JpaRepository<Device, UUID> {
    Optional<Device> findByIdAndUserId(UUID id, UUID userId);
    List<Device> findByUserIdOrderByLastSeenAtDesc(UUID userId);
}
