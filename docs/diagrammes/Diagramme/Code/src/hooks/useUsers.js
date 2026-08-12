import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as authApi from '../api/auth';
import useAuthStore from '../store/useAuthStore';

export const userKeys = {
  all: ['users'],
};

// ── Fetch ─────────────────────────────────────────────────────────────────────

export function useUserList() {
  return useQuery({
    queryKey: userKeys.all,
    queryFn: authApi.getUsers,
    staleTime: 30_000,
  });
}

// ── Current user / role ───────────────────────────────────────────────

export function useCurrentUserRole() {
  return useAuthStore(
    s => s.user?.role ?? s.role ?? s.auth?.role ?? null
  );
}

export function useCurrentUser() {
  return useAuthStore(s => s.user);
}

// ── Permission helpers ────────────────────────────────────────────────────────

export function canManage(actorRole, targetRole) {
  if (!actorRole) return false;
  if (actorRole === 'superuser') return true;
  if (actorRole === 'admin') {
    return targetRole === 'user' || targetRole === 'admin';
  }
  return false;
}

export function assignableRoles(actorRole) {
  if (actorRole === 'superuser') return ['user', 'technician', 'supervisor', 'admin', 'superuser'];
  if (actorRole === 'admin') return ['user', 'admin'];
  return [];
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ data, profilePhotoFile } = {}) => {
      const payload = { ...(data ?? {}) };
      if (profilePhotoFile) {
        const picture = await authApi.uploadUserProfilePicture(profilePhotoFile);
        payload.profile_picture_id = picture.id;
        payload.profile_photo_url = picture.public_url;
      }
      return authApi.createUser(payload);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data, profilePhotoFile }) => {
      const payload = { ...(data ?? {}) };
      if (profilePhotoFile) {
        const picture = await authApi.uploadUserProfilePicture(profilePhotoFile);
        payload.profile_picture_id = picture.id;
        payload.profile_photo_url = picture.public_url;
      }
      return authApi.updateUser(id, payload);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all }),
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => authApi.deleteUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all }),
  });
}
