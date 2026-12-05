package com.statesync.session;

import com.statesync.auth.Device;
import com.statesync.auth.DeviceRepository;
import com.statesync.session.SessionDtos.DeviceSessionView;
import com.statesync.session.SessionDtos.PutSessionRequest;
import com.statesync.sync.SyncRealtimeNotifier;
import com.statesync.workspace.WorkspaceAccessService;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class SessionService {

    private final WorkspaceAccessService accessService;
    private final DeviceRepository deviceRepository;
    private final SessionSnapshotRepository sessionRepository;
    private final ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider;

    public SessionService(
            WorkspaceAccessService accessService,
            DeviceRepository deviceRepository,
            SessionSnapshotRepository sessionRepository,
            ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider) {
        this.accessService = accessService;
        this.deviceRepository = deviceRepository;
        this.sessionRepository = sessionRepository;
        this.realtimeNotifierProvider = realtimeNotifierProvider;
    }

    @Transactional(readOnly = true)
    public List<DeviceSessionView> listSessions(UUID workspaceId, UUID userId) {
        accessService.requireMember(workspaceId, userId);

        List<Device> userDevices = deviceRepository.findByUserIdOrderByLastSeenAtDesc(userId);
        if (userDevices.isEmpty()) {
            return List.of();
        }
        List<UUID> deviceIds = userDevices.stream().map(Device::getId).toList();
        Map<UUID, SessionSnapshot> snapshotByDevice = sessionRepository
                .findByIdWorkspaceIdAndIdDeviceIdIn(workspaceId, deviceIds)
                .stream()
                .collect(Collectors.toMap(SessionSnapshot::getDeviceId, s -> s));

        return userDevices.stream()
                .map(d -> {
                    SessionSnapshot snap = snapshotByDevice.get(d.getId());
                    return new DeviceSessionView(
                            d.getId(),
                            d.getName(),
                            d.getLastSeenAt(),
                            d.getPendingCount(),
                            snap != null ? snap.getClientRev() : 0L,
                            snap != null ? snap.getUpdatedAt() : null,
                            snap != null ? snap.getState() : null);
                })
                .sorted(Comparator.comparing(
                        (DeviceSessionView v) -> v.updatedAt() != null ? v.updatedAt() : v.lastSeenAt(),
                        Comparator.reverseOrder()))
                .toList();
    }

    @Transactional
    public DeviceSessionView putSession(UUID workspaceId, UUID deviceId, UUID userId, PutSessionRequest request) {
        accessService.requireMember(workspaceId, userId);
        Device device = accessService.requireOwnedDevice(deviceId, userId);

        Instant now = Instant.now();
        device.setLastSeenAt(now);
        deviceRepository.save(device);

        Optional<SessionSnapshot> existingOpt = sessionRepository.findByIdWorkspaceIdAndIdDeviceId(workspaceId, deviceId);
        if (existingOpt.isPresent()) {
            SessionSnapshot existing = existingOpt.get();
            if (request.clientRev() <= existing.getClientRev()) {
                return new DeviceSessionView(
                        device.getId(),
                        device.getName(),
                        device.getLastSeenAt(),
                        device.getPendingCount(),
                        existing.getClientRev(),
                        existing.getUpdatedAt(),
                        existing.getState());
            }
            existing.setState(request.state());
            existing.setClientRev(request.clientRev());
            existing.setUpdatedAt(now);
            sessionRepository.save(existing);
        } else {
            SessionSnapshot created = new SessionSnapshot(workspaceId, deviceId, request.state(), request.clientRev(), now);
            sessionRepository.save(created);
        }

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            SyncRealtimeNotifier notifier = realtimeNotifierProvider.getIfAvailable();
            if (notifier != null) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        notifier.notifySessionChanged(workspaceId, deviceId);
                    }
                });
            }
        }

        return new DeviceSessionView(
                device.getId(),
                device.getName(),
                device.getLastSeenAt(),
                device.getPendingCount(),
                request.clientRev(),
                now,
                request.state());
    }
}
