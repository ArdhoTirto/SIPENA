from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import Role, User
from ..schemas import Token, UserCreate, UserOut, UserUpdate
from ..security import create_access_token, hash_password, verify_password
from ..services import login_guard
from ..services.audit import log

auth_router = APIRouter(prefix="/api/auth", tags=["Auth"])
users_router = APIRouter(prefix="/api/users", tags=["Pengguna"])


@auth_router.post("/login", response_model=Token)
def login(request: Request, form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    key = (request.client.host if request.client else "-", form.username.lower())
    wait = login_guard.seconds_locked(key)
    if wait:
        raise HTTPException(429, f"Terlalu banyak percobaan login gagal. Coba lagi dalam {wait // 60 + 1} menit.")
    user = db.query(User).filter(User.username == form.username).first()
    if not user or not verify_password(form.password, user.password_hash):
        login_guard.fail(key)
        raise HTTPException(401, "Username atau password salah")
    login_guard.reset(key)
    if not user.is_active:
        raise HTTPException(403, "Akun dinonaktifkan")
    log(db, user, "LOGIN", "user", user.id)
    db.commit()
    return Token(access_token=create_access_token(user.username, user.role.value),
                 role=user.role, full_name=user.full_name)


@auth_router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@users_router.get("", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), _: User = Depends(require_roles(Role.ADMIN))):
    return db.query(User).order_by(User.id).all()


@users_router.post("", response_model=UserOut, status_code=201)
def create_user(data: UserCreate, db: Session = Depends(get_db), admin: User = Depends(require_roles(Role.ADMIN))):
    if db.query(User).filter(User.username == data.username).first():
        raise HTTPException(409, "Username sudah dipakai")
    user = User(username=data.username, full_name=data.full_name, role=data.role,
                password_hash=hash_password(data.password))
    db.add(user)
    db.flush()
    log(db, admin, "CREATE", "user", user.id, f"{user.username} ({user.role.value})")
    db.commit()
    return user


@users_router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: int, data: UserUpdate, db: Session = Depends(get_db),
                admin: User = Depends(require_roles(Role.ADMIN))):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    if user.id == admin.id and (data.is_active is False or (data.role and data.role != Role.ADMIN)):
        raise HTTPException(400, "Admin tidak dapat menonaktifkan / menurunkan perannya sendiri")
    changes = data.model_dump(exclude_unset=True)
    if "password" in changes:
        user.password_hash = hash_password(changes.pop("password"))
    for k, v in changes.items():
        setattr(user, k, v)
    log(db, admin, "UPDATE", "user", user.id, ", ".join(data.model_dump(exclude_unset=True).keys()))
    db.commit()
    return user
