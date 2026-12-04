import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

# A measurement may be recorded a little after it was taken, never before it happens.
FUTURE_TOLERANCE = timedelta(minutes=5)


class VitalSignCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    measured_at: datetime
    heart_rate: int | None = Field(default=None, ge=20, le=250)
    systolic: int | None = Field(default=None, ge=50, le=300)
    diastolic: int | None = Field(default=None, ge=20, le=200)
    oxygen_saturation: int | None = Field(default=None, ge=50, le=100)
    temperature: Decimal | None = Field(default=None, ge=30, le=45, max_digits=3, decimal_places=1)
    weight_kg: Decimal | None = Field(default=None, gt=0, le=400, max_digits=4, decimal_places=1)
    height_cm: int | None = Field(default=None, ge=30, le=250)

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        if self.measured_at.tzinfo is None:
            raise ValueError("Indica a data e hora com fuso horário.")
        if self.measured_at > datetime.now(UTC) + FUTURE_TOLERANCE:
            raise ValueError("A medição não pode ser no futuro.")
        if (self.systolic is None) != (self.diastolic is None):
            raise ValueError("Indica a tensão arterial sistólica e diastólica.")
        if self.systolic is not None and self.diastolic is not None and self.systolic <= self.diastolic:
            raise ValueError("A tensão sistólica tem de ser maior do que a diastólica.")
        measures = (self.heart_rate, self.systolic, self.oxygen_saturation, self.temperature, self.weight_kg, self.height_cm)
        if all(value is None for value in measures):
            raise ValueError("Indica pelo menos uma medição.")
        return self


class VitalSignOut(BaseModel):
    """The same for the patient and the care team: who measured it by name, no staff identifiers."""

    id: uuid.UUID
    measured_at: datetime
    heart_rate: int | None
    systolic: int | None
    diastolic: int | None
    oxygen_saturation: int | None
    temperature: float | None
    weight_kg: float | None
    height_cm: int | None
    recorded_by: str
