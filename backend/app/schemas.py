"""Pydantic request/response schemas for the Give U Forward API."""

from typing import Literal
from pydantic import BaseModel, Field


class OtpRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=254)


class OtpVerification(BaseModel):
    identifier: str = Field(min_length=3, max_length=254)
    code: str = Field(pattern=r"^\d{6}$")
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=12, max_length=128)


class InviteRegistration(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    email: str = Field(min_length=3, max_length=254)
    registration_number: str | None = Field(default=None, max_length=100)
    access_key: str = Field(min_length=16, max_length=200)
    password: str = Field(min_length=12, max_length=128)


class SignIn(BaseModel):
    role: Literal["user", "ngo", "admin"]
    identifier: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class ApplicationDecision(BaseModel):
    status: Literal["active", "rejected"]


class DonationReview(BaseModel):
    decision: Literal["approve", "reject"]
    note: str = Field(default="", max_length=500)
    checklist: dict[str, bool]


class PickupUpdate(BaseModel):
    status: Literal["picked_up", "delivered"]
    note: str = Field(default="", max_length=500)
